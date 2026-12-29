-- Um pedido reserva a faixa inteira. Cada posição se confirma na transação da própria leva.
create table app_private.project_batch_positions (
  organization_id uuid not null references public.organizations on delete cascade,
  request_id uuid not null, actor_id uuid not null, ordinal integer not null check(ordinal between 1 and 100),
  pipeline_id uuid not null, offer_id uuid not null, board_version integer not null, offer_version integer not null,
  batch integer not null check(batch between 1 and 999999900),
  first_ad integer not null check(first_ad between 1 and 999999900),
  bodies integer not null check(bodies between 1 and 500),
  hooks integer not null check(hooks between 1 and 500 and bodies*hooks<=500),
  draft jsonb not null, automatic boolean not null, decision_id uuid not null default gen_random_uuid(),
  writing boolean not null default false, receipts jsonb, created_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,request_id,ordinal), unique(organization_id,offer_id,batch)
);
alter table app_private.project_batch_positions enable row level security;
revoke all on app_private.project_batch_positions from public,anon,authenticated,service_role;
grant select,insert,update on app_private.project_batch_positions to service_role;

-- Os comandos manuais também passam por aqui, inclusive no intervalo entre duas requisições.
create function app_private.guard_reserved_batch() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text,23));
  if exists(select from app_private.project_batch_positions r where r.organization_id=new.organization_id
    and r.offer_id=new.offer_id and r.receipts is null and not r.writing
    and (r.batch=new.batch or new.ad between r.first_ad and r.first_ad+r.bodies-1)) then
    raise sqlstate 'PT409';
  end if;
  return new;
end $$;
create trigger guard_reserved_batch before insert on app_private.work_items
  for each row when (new.offer_id is not null and (new.batch is not null or new.ad is not null))
  execute function app_private.guard_reserved_batch();
revoke all on function app_private.guard_reserved_batch() from public,anon,authenticated;
grant execute on function app_private.guard_reserved_batch() to service_role;

create function app_private.project_batches(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  action text:=p_input->>'action';
  request uuid:=(p_input->>'requestId')::uuid;
  commands jsonb:=p_input->'commands';
  first_cmd jsonb:=commands->0;
  cmd jsonb:=p_input->'command';
  slot app_private.project_batch_positions;
  board app_private.work_pipelines;
  offer app_private.work_items;
  assigned jsonb;
  receipt jsonb;
  position_no int:=(p_input->>'position')::int;
  board_id uuid;
  offer_id_in uuid;
  next_batch int;
  next_ad int;
  total int;
  entry record;
  automatic boolean:=coalesce((p_input->>'automatic')::boolean,false);
begin
  if action is null or action not in ('reserve','commit','read') or request is null then raise sqlstate 'PT400'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,23));
  perform from public.organization_members where organization_id=p_org and user_id=p_actor
    and role in ('cliente','admin') for share;
  if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
    or not app_private.project_allowed(p_org,case when action='read' then array['panel','read']
      else array['panel','read','write'] end) then raise sqlstate 'PT403'; end if;

  select * into slot from app_private.project_batch_positions r
    where r.organization_id=p_org and r.request_id=request and r.ordinal=coalesce(position_no,1);
  if found then
    if slot.actor_id<>p_actor then raise sqlstate 'PT403'; end if;
    board_id:=slot.pipeline_id;
    offer_id_in:=slot.offer_id;
  elsif action='reserve' then
    board_id:=(first_cmd->>'pipelineId')::uuid;
    offer_id_in:=(first_cmd->>'offerId')::uuid;
  else raise sqlstate 'PT403'; end if;
  select * into board from app_private.work_pipelines b where b.organization_id=p_org and b.id=board_id for share;
  if not found or coalesce(app_private.work_role(p_org,p_actor,board_id),'') not in ('owner','leader')
    or lower(btrim(board.title))<>'copywriting' then raise sqlstate 'PT403'; end if;
  select * into offer from app_private.work_items i where i.organization_id=p_org and i.id=offer_id_in
    and i.kind='offer' and not i.archived and app_private.work_role(p_org,p_actor,i.pipeline_id) is not null for share;
  if not found then raise sqlstate 'PT403'; end if;

  if action='reserve' then
    total:=jsonb_array_length(commands);
    if total is null or total not between 1 and 100 then raise sqlstate 'PT400'; end if;
    if slot.request_id is not null then
      if automatic<>slot.automatic or commands is distinct from
        (select jsonb_agg(r.draft order by r.ordinal) from app_private.project_batch_positions r
          where r.organization_id=p_org and r.request_id=request) then raise sqlstate 'PT409'; end if;
    else
      select greatest(coalesce(max(i.batch),0),coalesce((select max(r.batch)
          from app_private.project_batch_positions r where r.organization_id=p_org and r.offer_id=offer.id),0))+1,
        greatest(coalesce(max(i.ad),0),coalesce((select max(r.first_ad+r.bodies-1)
          from app_private.project_batch_positions r where r.organization_id=p_org and r.offer_id=offer.id),0))+1
        into next_batch,next_ad from app_private.work_items i where i.organization_id=p_org and i.offer_id=offer.id;
      for entry in select * from jsonb_array_elements(commands) with ordinality a(d,n) loop
        if entry.d->>'action' is distinct from 'create' or entry.d->>'taskType' is distinct from 'creative_batch'
          or entry.d->>'offerId' is distinct from offer.id::text or entry.d->>'pipelineId' is distinct from board.id::text
          or nullif(btrim(entry.d->>'description'),'') is null or entry.d->'brief' is null
          or not exists(select from jsonb_array_elements(board.stages) s where s->>'id'=entry.d->>'stageId'
            and not coalesce((s->>'completed')::boolean,false)) then raise sqlstate 'PT400'; end if;
        if app_private.work_role(p_org,(entry.d->>'assigneeId')::uuid,board.id) is distinct from 'member'
          then raise sqlstate 'PT403'; end if;
        if next_batch>999999900 or next_ad+(entry.d#>>'{brief,bodies}')::int-1>999999900 then raise sqlstate 'PT409'; end if;
        insert into app_private.project_batch_positions(organization_id,request_id,actor_id,ordinal,pipeline_id,
          offer_id,board_version,offer_version,batch,first_ad,bodies,hooks,draft,automatic)
        values(p_org,request,p_actor,entry.n,board.id,offer.id,board.version,offer.version,next_batch,next_ad,
          (entry.d#>>'{brief,bodies}')::int,(entry.d#>>'{brief,hooks}')::int,entry.d,automatic);
        next_batch:=next_batch+1;
        next_ad:=next_ad+(entry.d#>>'{brief,bodies}')::int;
      end loop;
    end if;
  elsif action='commit' then
    if position_no is null or cmd is null then raise sqlstate 'PT400'; end if;
    if slot.receipts is not null then return slot.receipts; end if;
    if exists(select from app_private.project_batch_positions r where r.organization_id=p_org
       and r.request_id=request and r.ordinal<position_no and r.receipts is null)
      or board.version<>slot.board_version or offer.version<>slot.offer_version then raise sqlstate 'PT409'; end if;
    if cmd->>'offerId' is distinct from offer.id::text or cmd->>'pipelineId' is distinct from board.id::text
      or cmd->>'action' is distinct from 'create' or cmd->>'taskType' is distinct from 'creative_batch'
      or cmd->>'stageId' is distinct from slot.draft->>'stageId' or cmd->>'deadline' is distinct from slot.draft->>'deadline'
      or cmd->>'description' is distinct from slot.draft->>'description'
      or cmd->>'assigneeId' is distinct from slot.draft->>'assigneeId'
      or (cmd->>'batch')::int is distinct from slot.batch
      or (cmd#>>'{brief,firstAd}')::int is distinct from slot.first_ad
      or (cmd#>>'{brief,bodies}')::int is distinct from slot.bodies
      or (cmd#>>'{brief,hooks}')::int is distinct from slot.hooks
      or jsonb_array_length(cmd->'children') is distinct from slot.bodies*slot.hooks then raise sqlstate 'PT400'; end if;
    assigned:=app_private.project_distribution(p_org,p_actor,jsonb_build_object(
      'action','plan','requestId',slot.decision_id,'pipelineId',board.id,'offerId',offer.id,
      'taskType','creative_batch','itemId',null,'deadline',cmd->'deadline',
      'nominee',case when not slot.automatic then cmd->'assigneeId' end));
    if assigned->>'selectedId' is distinct from cmd->>'assigneeId' then raise sqlstate 'PT409'; end if;

    update app_private.project_batch_positions set writing=true
      where organization_id=p_org and request_id=request and ordinal=position_no;
    receipt:=app_private.write_editing_items(p_org,p_actor,jsonb_build_array(cmd));
    if jsonb_array_length(receipt) is distinct from 1+slot.hooks*slot.bodies or
      (select count(*) from jsonb_array_elements(receipt) with ordinality a(item,n)
       join app_private.work_items i on i.organization_id=p_org and i.id=(a.item->>'id')::uuid
       where i.pipeline_id=board.id and i.offer_id=offer.id and i.batch=slot.batch
       and i.assignee_id=(cmd->>'assigneeId')::uuid and i.description=cmd->>'description'
       and i.deadline is not distinct from (cmd->>'deadline')::date
       and ((n=1 and i.task_type='creative_batch') or (n>1 and i.task_type='creative' and
         i.parent_id=(receipt->0->>'id')::uuid and i.ad=slot.first_ad+(n-2)/slot.hooks
         and i.hook=1+(n-2)%slot.hooks)))<>1+slot.hooks*slot.bodies then raise sqlstate 'PT409'; end if;
    update app_private.project_batch_positions set writing=false,receipts=receipt
      where organization_id=p_org and request_id=request and ordinal=position_no;
    return receipt;
  end if;

  return (select jsonb_agg(jsonb_build_object('position',r.ordinal,'batch',r.batch,'firstAd',r.first_ad,
    'items',r.receipts,'decisionId',case when r.receipts is not null then r.decision_id end) order by r.ordinal)
    from app_private.project_batch_positions r where r.organization_id=p_org and r.request_id=request);
end $$;
revoke all on function app_private.project_batches(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.project_batches(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
