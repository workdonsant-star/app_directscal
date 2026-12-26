create table app_private.work_squads (
 organization_id uuid primary key references public.organizations on delete cascade,
 revision int not null check(revision>0),
 board jsonb not null check(jsonb_typeof(board)='object'),
 updated_by uuid not null, updated_at timestamptz not null default clock_timestamp()
);
alter table app_private.work_squads enable row level security;
revoke all on app_private.work_squads from public,anon,authenticated,service_role;
grant select,insert,update on app_private.work_squads to service_role;

create function app_private.work_squads_board(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 current_board app_private.work_squads;
begin
 perform from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
 if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin')
   then raise sqlstate 'PT403'; end if;
 if p_input ? 'board' then
   perform pg_advisory_xact_lock(hashtextextended(p_org::text,83));
 end if;
 select * into current_board from app_private.work_squads where organization_id=p_org;
 if p_input ? 'board' then
   if coalesce(current_board.revision,0) is distinct from (p_input->>'revision')::int then raise sqlstate 'PT409'; end if;
   insert into app_private.work_squads(organization_id,revision,board,updated_by)
     values(p_org,coalesce(current_board.revision,0)+1,p_input->'board',p_actor)
     on conflict(organization_id) do update set revision=excluded.revision,board=excluded.board,
       updated_by=excluded.updated_by,updated_at=clock_timestamp() returning * into current_board;
 end if;
 return jsonb_build_object('revision',coalesce(current_board.revision,0),'board',coalesce(current_board.board,
 '{"tribes":[],"squads":[],"chapters":[],"guilds":[],"assignments":[]}'::jsonb));
end $$;
revoke all on function app_private.work_squads_board(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.work_squads_board(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
