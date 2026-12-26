-- O mesmo orçamento de contato atende às duas origens da fila.
alter table app_private.routine_contact_reservations
  drop constraint routine_contact_reservations_job_id_fkey,
  add foreign key(job_id) references app_private.slack_delivery_jobs on delete cascade;

create table app_private.project_contacts (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 item_id uuid not null,
 item_version integer not null,
 board_version integer not null,
 authorized_by uuid not null,
 target uuid,
 escalate boolean not null,
 question text not null,
 scheduled_at timestamptz not null,
 comment_id uuid,
 job_id uuid unique references app_private.slack_delivery_jobs on delete cascade,
 state text not null default 'agendado',
 proposal text,
 decision text,
 last_ts numeric,
 unique(organization_id,item_id,item_version),
 foreign key(organization_id,item_id) references app_private.work_items on delete cascade
);
create table app_private.project_responses (
 job_id uuid primary key references app_private.slack_delivery_jobs on delete cascade,
 contact_id uuid not null references app_private.project_contacts on delete cascade,
 response text not null
);
alter table app_private.project_contacts enable row level security;
alter table app_private.project_responses enable row level security;
revoke all on app_private.project_contacts,app_private.project_responses from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_contacts to service_role;
grant select,insert on app_private.project_responses to service_role;

create view app_private.eligible_project_contacts with (security_invoker=true) as
select c.id,c.organization_id,c.item_id,c.question,c.target,i.title,i.assignee_id,i.deadline,
 l.slack_team_id,l.slack_user_id,policy.id as policy_id,policy.time_zone,policy.weekdays,policy.start_hour,
 policy.end_hour,policy.max_person_per_day,policy.max_company_per_day,
 (select s->>'title' from jsonb_array_elements(p.stages) s where s->>'id'=c.target::text) as destination
from app_private.project_contacts c
join app_private.work_items i on i.id=c.item_id and i.organization_id=c.organization_id and i.version=c.item_version
join app_private.work_pipelines p on p.organization_id=i.organization_id and p.id=i.pipeline_id and p.version=c.board_version
join app_private.slack_identity_links l on l.organization_id=c.organization_id and l.user_id=i.assignee_id
join app_private.slack_installations a on a.organization_id=c.organization_id and a.team_id=l.slack_team_id and a.revoked_at is null
join lateral (select * from app_private.routine_contact_policies where organization_id=c.organization_id order by revision desc limit 1) policy on policy.enabled
where not i.archived and i.kind='task' and app_private.work_role(c.organization_id,c.authorized_by,p.id)='owner'
 and app_private.work_role(c.organization_id,i.assignee_id,p.id) is not null
 and string_to_array(a.scope,',')@>array['users:read','im:write','chat:write','im:history']
 and exists(select from public.organization_sectors s
   where s.organization_id=c.organization_id and s.id=any(policy.sector_ids) and s.active and (
     exists(select from public.organization_people person join public.organization_sector_memberships m
       on m.person_id=person.id and m.organization_id=person.organization_id
       where person.organization_id=c.organization_id and person.auth_user_id=i.assignee_id and person.status='ativo' and m.sector_id=s.id)
     or exists(select from app_private.organization_sector_slack_leaders z where z.organization_id=c.organization_id
       and z.sector_id=s.id and z.slack_team_id=l.slack_team_id and z.slack_user_id=l.slack_user_id)));
revoke all on app_private.eligible_project_contacts from public,anon,authenticated;
grant select on app_private.eligible_project_contacts to service_role;

create function app_private.project_settings(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  action text:=p_input->>'action';
  task app_private.work_items;
  board app_private.work_pipelines;
  target_id uuid:=(p_input->>'target')::uuid;
  contact uuid;
begin
  perform from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin') then raise sqlstate 'PT403'; end if;
  if action='schedule' then
    select * into task from app_private.work_items where organization_id=p_org and id=(p_input->>'itemId')::uuid
      and kind='task' and version=(p_input->>'version')::int and not archived and assignee_id is not null for share;
    if not found then raise sqlstate 'PT409'; end if;
    select * into board from app_private.work_pipelines where organization_id=p_org and id=task.pipeline_id for share;
    if board.version is distinct from (p_input->>'boardVersion')::int or not exists(
       select from jsonb_array_elements(board.stages) with ordinality a(stage,n)
       where a.stage->>'id'=task.stage_id::text and not coalesce((a.stage->>'completed')::boolean,false)
       and (target_id is null or (board.stages->(n::int)->>'id'=target_id::text and
         not coalesce((board.stages->(n::int)->>'completed')::boolean,false)))
    ) then raise sqlstate 'PT409'; end if;
    insert into app_private.project_contacts(organization_id,item_id,item_version,board_version,authorized_by,target,escalate,question,scheduled_at)
      values(p_org,task.id,task.version,board.version,p_actor,target_id,(p_input->>'escalate')::boolean,
        p_input->>'question',(p_input->>'scheduledAt')::timestamptz) returning id into contact;
    if not exists(select from app_private.eligible_project_contacts where id=contact) then raise sqlstate 'PT403'; end if;
  elsif action='cancel' then
    update app_private.project_contacts set state='cancelado' where id=(p_input->>'id')::uuid and organization_id=p_org
      and state in ('agendado','fila','esclarecer','confirmar');
    if not found then raise sqlstate 'PT409'; end if;
  elsif action is distinct from 'list' then raise sqlstate 'PT400'; end if;
  return jsonb_build_object('tasks',coalesce((select jsonb_agg(jsonb_build_object(
    'id',i.id,'title',i.title,'version',i.version,'boardVersion',p.version,'board',p.title,
    'stage',s->>'title','deadline',i.deadline,'next',case when not coalesce((p.stages->(n::int)->>'completed')::boolean,false)
      then p.stages->(n::int) end) order by i.deadline,i.title)
    from app_private.work_items i join app_private.work_pipelines p on p.organization_id=p_org and p.id=i.pipeline_id
    cross join lateral jsonb_array_elements(p.stages) with ordinality a(s,n)
    where i.organization_id=p_org and i.kind='task' and i.assignee_id is not null and not i.archived and s->>'id'=i.stage_id::text
      and not coalesce((s->>'completed')::boolean,false)
      and not exists(select from app_private.project_contacts c where c.organization_id=p_org and c.item_id=i.id and c.item_version=i.version)),'[]'),
    'contacts',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'title',i.title,'scheduledAt',c.scheduled_at,'state',
    case when c.state='fila' and j.delivered_ts is not null then
      case when j.updated_at<now()-interval '24 hours' then case when c.escalate then 'supervisão por silêncio' else 'sem resposta' end
      else 'aguardando resposta' end
    when c.state='fila' and j.status in ('incerto','falhou') then j.status
    when c.state='fila' and j.status='concluido' then 'cancelado'
    else c.state end) order by c.scheduled_at desc)
    from app_private.project_contacts c join app_private.work_items i on i.organization_id=p_org and i.id=c.item_id
    left join app_private.slack_delivery_jobs j on j.id=c.job_id where c.organization_id=p_org),'[]'));
end $$;

create function app_private.schedule_projects() returns integer language plpgsql security invoker set search_path='' as $$
declare c app_private.project_contacts; eligible app_private.eligible_project_contacts; job uuid; total integer:=0;
begin
 for c in select * from app_private.project_contacts where state='agendado' and scheduled_at<=clock_timestamp()
    order by scheduled_at limit 25 for update skip locked loop
   select * into eligible from app_private.eligible_project_contacts where id=c.id;
   if not found then
     update app_private.project_contacts set state='reavaliar' where id=c.id;
     continue;
   end if;
   insert into app_private.slack_delivery_jobs(event_id,organization_id,team_id,question)
     values('project:'||c.id,c.organization_id,eligible.slack_team_id,jsonb_build_object('kind','projeto',
     'teamId',eligible.slack_team_id,'userId',eligible.slack_user_id,'channel','pendente','ts','0.0','cycleId',c.id))
     returning id into job;
   update app_private.project_contacts set job_id=job,state='fila' where id=c.id;
   total:=total+1;
 end loop;
 return total;
end $$;

create function app_private.project_contact_context(p_job uuid,p_lease uuid,p_reserve boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  j app_private.slack_delivery_jobs;
  e app_private.eligible_project_contacts;
  local_now timestamp;
  cancelled jsonb:='{"disposition":"cancelar"}';
begin
 select * into j from app_private.slack_delivery_jobs where id=p_job and lease_id=p_lease and status='processando'
   and lease_until>clock_timestamp() and question->>'kind'='projeto' for update;
 if not found then raise sqlstate 'PT409'; end if;
 perform pg_advisory_xact_lock(hashtextextended('routine-policy:'||j.organization_id::text,0));
 select eligible.* into e from app_private.project_contacts c join app_private.eligible_project_contacts eligible on eligible.id=c.id
   where c.job_id=j.id and c.organization_id=j.organization_id and c.state='fila' and eligible.slack_team_id=j.team_id
     and eligible.slack_user_id=j.question->>'userId' and c.id::text=j.question->>'cycleId';
 if not found then return cancelled; end if;
 local_now:=clock_timestamp() at time zone e.time_zone;
 if extract(isodow from local_now)::int<>all(e.weekdays) or extract(hour from local_now)<e.start_hour or extract(hour from local_now)>=e.end_hour
   or (not exists(select from app_private.routine_contact_reservations where job_id=j.id and local_date=local_now::date)
       and exists(select from app_private.routine_contact_reservations where organization_id=j.organization_id and local_date=local_now::date
         having count(*)>=e.max_company_per_day or count(*) filter(where team_id=j.team_id and user_id=e.slack_user_id)>=e.max_person_per_day))
 then return jsonb_build_object('disposition','adiar','availableAt',clock_timestamp()+interval '30 minutes'); end if;
 if p_reserve then
   insert into app_private.routine_contact_reservations(job_id,organization_id,local_date,team_id,user_id)
     values(j.id,j.organization_id,local_now::date,j.team_id,e.slack_user_id) on conflict do nothing;
 end if;
 return jsonb_build_object('disposition','enviar','title',e.title,'deadline',e.deadline,'question',e.question,'destination',e.destination);
end $$;

create function app_private.project_reply(p_job uuid,p_lease uuid,p_active boolean)
returns text language plpgsql security invoker set search_path='' as $$
declare
 j app_private.slack_delivery_jobs;
 c app_private.project_contacts;
 task app_private.work_items;
 e app_private.eligible_project_contacts;
 receipt text;
 answer text;
 stamp numeric;
 agent constant uuid:='00000000-0000-4000-8000-000000000008';
 generated_comment uuid;
begin
 select * into j from app_private.slack_delivery_jobs where id=p_job and status='processando' and lease_id=p_lease
   and lease_until>clock_timestamp() and question->>'kind'='direct' and question->>'channel' like 'D%' for update;
 if not found then return null; end if;
 select contact.* into c from app_private.project_contacts contact join app_private.slack_delivery_jobs sent on sent.id=contact.job_id
   where contact.organization_id=j.organization_id and sent.organization_id=j.organization_id and sent.team_id=j.team_id
   and sent.question->>'userId'=j.question->>'userId' and sent.delivered_ts=j.question->>'threadTs'
   and sent.reply->>'channel'=j.question->>'channel' for update of contact;
 if not found then return null; end if;
 if not p_active then return ''; end if;
 select response into receipt from app_private.project_responses where job_id=j.id;
 if found then return receipt; end if;
 stamp:=(j.question->>'ts')::numeric;
 if stamp<=coalesce(c.last_ts,(j.question->>'threadTs')::numeric) or c.state not in ('fila','esclarecer','confirmar') then return ''; end if;
 perform from app_private.work_pipelines p join app_private.work_items i on i.organization_id=p.organization_id and i.pipeline_id=p.id
   where i.id=c.item_id and i.organization_id=c.organization_id for share of p;
 select * into task from app_private.work_items where organization_id=c.organization_id and id=c.item_id for update;
 select * into e from app_private.eligible_project_contacts where id=c.id and slack_team_id=j.team_id and slack_user_id=j.question->>'userId';
 if not found then
   update app_private.project_contacts set state='reavaliar' where id=c.id;
   return 'O contexto mudou. A tarefa precisa ser reavaliada. Nenhuma alteração foi aplicada.';
 end if;
 answer:=btrim(j.question->>'text');
 if upper(answer)='CONFIRMO' and c.state='confirmar' and exists(
   select from app_private.project_responses r join app_private.slack_delivery_jobs previous on previous.id=r.job_id
    where r.contact_id=c.id and (previous.question->>'ts')::numeric=c.last_ts and previous.delivered_ts::numeric<stamp
 ) then
   if c.decision='revisao' and c.target is not null then
     update app_private.work_items set stage_id=c.target,version=version+1 where organization_id=c.organization_id and id=c.item_id;
     insert into app_private.work_events(organization_id,item_id,version,actor_id,previous_stage,current_stage,stage_title,completed,snapshot)
       select i.organization_id,i.id,i.version,agent,task.stage_id,c.target,e.destination,false,to_jsonb(i)-'organization_id'
       from app_private.work_items i where i.organization_id=c.organization_id and i.id=c.item_id;
   end if;
   insert into app_private.work_comments(organization_id,item_id,author_id,body)
     values(c.organization_id,c.item_id,agent,'Relato confirmado pelo responsável no Slack · '||c.proposal||' · Referência '||c.id)
     returning id into generated_comment;
   insert into app_private.work_comment_events(organization_id,item_id,comment_id,version,actor_id,action)
     values(c.organization_id,c.item_id,generated_comment,1,agent,'create');
   c.state:=case when c.decision='bloqueio' and c.escalate then 'supervisão por bloqueio' else 'registrado' end;
   receipt:=case when c.decision='revisao' and c.target is not null then 'Relato registrado e etapa atualizada. A entrega aguarda validação humana.'
     else 'Relato registrado como comentário. A etapa foi mantida.' end;
 elsif upper(answer)='CANCELAR' then
   c.state:='cancelado'; receipt:='Acompanhamento cancelado sem alteração na tarefa.';
 elsif length(answer)<=2000 and (answer~*'^revisão (https://[^[:space:]<>]+|<https://[^[:space:]<>]+>)$'
     or answer~*'^(bloqueio|andamento) [^[:space:]].{4,}$') then
   c.decision:=case when answer~*'^revisão ' then 'revisao' when answer~*'^bloqueio ' then 'bloqueio' else 'andamento' end;
   c.proposal:=answer; c.state:='confirmar';
   receipt:='Vou registrar como comentário a sua mensagem anterior. '||
     case when c.decision='revisao' and c.target is not null then 'Também vou mover para '||e.destination||'. '
       when c.decision='bloqueio' and c.escalate then 'O bloqueio aparecerá na supervisão da empresa. '
       else 'A etapa será mantida. ' end||'Responda CONFIRMO ou CANCELAR nesta conversa.';
 else
   c.state:='esclarecer'; c.proposal:=null; c.decision:=null;
   receipt:='Preciso de mais detalhes. Responda ANDAMENTO seguido do relato, BLOQUEIO seguido do motivo ou REVISÃO seguido somente do link HTTPS da entrega.';
 end if;
 update app_private.project_contacts set comment_id=generated_comment,state=c.state,decision=c.decision,proposal=c.proposal,last_ts=stamp where id=c.id;
 insert into app_private.project_responses(job_id,contact_id,response) values(j.id,c.id,receipt);
 return receipt;
end $$;
revoke all on function app_private.project_settings(uuid,uuid,jsonb),app_private.schedule_projects(),app_private.project_contact_context(uuid,uuid,boolean),app_private.project_reply(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function app_private.project_settings(uuid,uuid,jsonb),app_private.schedule_projects(),app_private.project_contact_context(uuid,uuid,boolean),app_private.project_reply(uuid,uuid,boolean) to service_role;
notify pgrst,'reload schema';
