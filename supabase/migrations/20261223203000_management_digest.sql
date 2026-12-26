create table app_private.management_digest_settings (
 organization_id uuid not null, user_id uuid not null, cadence text not null check(cadence in ('diario','semanal')),
 cutoff time not null, revision int not null,
 primary key(organization_id,user_id),
 foreign key(organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade
);
alter table app_private.management_digest_settings enable row level security;
revoke all on app_private.management_digest_settings from public,anon,authenticated,service_role;
grant select,insert,update on app_private.management_digest_settings to service_role;

create function app_private.management_digest(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 pref app_private.management_digest_settings;
 local_now timestamp:=clock_timestamp() at time zone 'America/Sao_Paulo';
 until_day date:=coalesce((p_input->>'day')::date,local_now::date);
 window_end timestamptz;
 window_start timestamptz;
begin
 perform from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
 if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin') then raise sqlstate 'PT403'; end if;
 if p_input->>'action'='configure' then
   perform pg_advisory_xact_lock(hashtextextended(p_org::text||p_actor::text,37));
   if coalesce((select revision from app_private.management_digest_settings where organization_id=p_org and user_id=p_actor),0)
     is distinct from (p_input->>'revision')::int then raise sqlstate 'PT409'; end if;
   insert into app_private.management_digest_settings values(p_org,p_actor,p_input->>'cadence',(p_input->>'cutoff')::time,1)
   on conflict(organization_id,user_id) do update set cadence=excluded.cadence,cutoff=excluded.cutoff,
     revision=app_private.management_digest_settings.revision+1;
 end if;
 select * into pref from app_private.management_digest_settings where organization_id=p_org and user_id=p_actor;
 if not found then pref.revision:=0; pref.cadence:='diario'; pref.cutoff:='09:00'; end if;
 if until_day>local_now::date then raise sqlstate 'PT400'; end if;
 if until_day+pref.cutoff>local_now then until_day:=until_day-1; end if;
 if pref.cadence='semanal' then until_day:=date_trunc('week',until_day::timestamp)::date; end if;
 window_end:=(until_day+pref.cutoff) at time zone 'America/Sao_Paulo';
 window_start:=((until_day-case when pref.cadence='semanal' then 7 else 1 end)+pref.cutoff) at time zone 'America/Sao_Paulo';
 return jsonb_build_object('cadence',pref.cadence,'cutoff',to_char(pref.cutoff,'HH24:MI'),'revision',pref.revision,
   'start',window_start,'end',window_end,
   'production',coalesce((select jsonb_agg(jsonb_build_object('item',e.item_id,'title',e.snapshot->>'title',
    'version',e.version,'stage',e.stage_title,'at',e.recorded_at,'completed',e.completed) order by e.recorded_at desc)
    from app_private.work_events e where e.organization_id=p_org and e.snapshot->>'kind'='task'
      and e.recorded_at>=window_start and e.recorded_at<window_end and e.previous_stage is distinct from e.current_stage),'[]'),
   'routinesAvailable',exists(select from app_private.manual_action_point_followups where organization_id=p_org and created_at<window_end),
   'routines',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'item',f.action_point_id,'title',f.title,
    'status',r.status,'at',r.confirmed_at) order by r.confirmed_at desc)
    from app_private.manual_action_point_reports r join app_private.manual_action_point_followups f
    on f.id=r.followup_id and f.organization_id=r.organization_id where r.organization_id=p_org and
    r.confirmed_at>=window_start and r.confirmed_at<window_end),'[]'),
   'projects',coalesce((select jsonb_agg(jsonb_build_object('item',c.item_id,'id',c.id,'title',i.title,
     'status',c.decision,'at',m.created_at,'reason',case when c.decision='bloqueio' then substr(c.proposal,10) end)
     order by m.created_at desc)
     from app_private.project_contacts c join app_private.work_items i on i.organization_id=c.organization_id and i.id=c.item_id
     join app_private.work_comments m on m.organization_id=c.organization_id and m.item_id=c.item_id
       and m.author_id='00000000-0000-4000-8000-000000000008' and m.id=c.comment_id
     where c.organization_id=p_org and c.state in ('registrado','supervisão por bloqueio')
       and m.created_at>=window_start and m.created_at<window_end),'[]'));
end $$;
revoke all on function app_private.management_digest(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.management_digest(uuid,uuid,jsonb) to service_role;
