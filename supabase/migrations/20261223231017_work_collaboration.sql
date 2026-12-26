create table app_private.work_checks (
 organization_id uuid not null, item_id uuid not null, id uuid not null default gen_random_uuid(),
 title text not null check(length(trim(title)) between 1 and 300),
 done boolean not null default false, removed boolean not null default false,
 version int not null default 1, created_at timestamptz not null default clock_timestamp(),
 primary key(organization_id,item_id,id),
 foreign key(organization_id,item_id) references app_private.work_items on delete cascade
);
create table app_private.work_check_events (
 organization_id uuid not null, item_id uuid not null, id uuid not null,
 version int not null, actor_id uuid not null, action text not null check(action in ('add','finish','reopen','remove')),
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(organization_id,item_id,id,version),
 foreign key(organization_id,item_id,id) references app_private.work_checks on delete cascade
);
create table app_private.work_reactions (
 organization_id uuid not null, item_id uuid not null, comment_id uuid not null, actor_id uuid not null,
 emoji text not null check(length(emoji)<=100 and emoji ~ '^[0-9a-f]{1,6}(-[0-9a-f]{1,6})*$'), active boolean not null,
 primary key(organization_id,item_id,comment_id,actor_id,emoji),
 foreign key(organization_id,item_id,comment_id) references app_private.work_comments on delete cascade
);
alter table app_private.work_checks enable row level security;
alter table app_private.work_check_events enable row level security;
alter table app_private.work_reactions enable row level security;
revoke all on app_private.work_checks,app_private.work_check_events,app_private.work_reactions from public,anon,authenticated,service_role;
grant select,insert,update on app_private.work_checks,app_private.work_reactions to service_role;
grant select,insert on app_private.work_check_events to service_role;

create function app_private.work_collaboration(p_org uuid,p_actor uuid,p_item uuid,p_input jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 op text:=p_input->>'action';
 board uuid;
 entry app_private.work_checks;
 thread jsonb;
begin
 if op in ('add','finish','reopen','remove','react') then
   select pipeline_id into board from app_private.work_items where organization_id=p_org and id=p_item;
   perform from app_private.work_pipelines where organization_id=p_org and id=board for share;
   if app_private.work_role(p_org,p_actor,board) is null then raise sqlstate 'PT403'; end if;
   perform from app_private.work_items where organization_id=p_org and id=p_item and pipeline_id=board and not archived for share;
   if not found then raise sqlstate 'PT409'; end if;
   if op='react' then
     perform from app_private.work_comments where organization_id=p_org and item_id=p_item
       and id=(p_input->>'id')::uuid and deleted_at is null for share;
     if not found then raise sqlstate 'PT409'; end if;
     insert into app_private.work_reactions values(p_org,p_item,(p_input->>'id')::uuid,p_actor,p_input->>'emoji',(p_input->>'active')::boolean)
       on conflict(organization_id,item_id,comment_id,actor_id,emoji) do update set active=excluded.active;
   else
     if op='add' then
       insert into app_private.work_checks(organization_id,item_id,title) values(p_org,p_item,p_input->>'title') returning * into entry;
     else
       update app_private.work_checks set version=version+1,removed=op='remove',done=case when op='remove' then done else op='finish' end
         where organization_id=p_org and item_id=p_item and id=(p_input->>'id')::uuid and not removed
           and version=(p_input->>'version')::int returning * into entry;
       if not found then raise sqlstate 'PT409'; end if;
     end if;
     insert into app_private.work_check_events(organization_id,item_id,id,version,actor_id,action)
       values(p_org,p_item,entry.id,entry.version,p_actor,op);
   end if;
   p_input:=null;
 end if;
 thread:=app_private.work_conversation(p_org,p_actor,p_item,p_input);
 return thread || jsonb_build_object(
   'checks',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'version',version,'done',done) order by created_at,id)
      from app_private.work_checks where organization_id=p_org and item_id=p_item and not removed),'[]'),
   'checkEvents',coalesce((select jsonb_agg(jsonb_build_object('id',id,'version',e.version,'action',action,'actorId',actor_id,'title',title,'recordedAt',recorded_at) order by recorded_at)
      from app_private.work_check_events e join app_private.work_checks using(organization_id,item_id,id)
      where organization_id=p_org and item_id=p_item),'[]'),
   'reactions',coalesce((select jsonb_agg(jsonb_build_object('id',comment_id,'emoji',emoji,'actorId',actor_id) order by emoji,actor_id)
      from app_private.work_reactions r join app_private.work_comments c on c.organization_id=r.organization_id and c.item_id=r.item_id and c.id=r.comment_id
      where r.organization_id=p_org and r.item_id=p_item and active and c.deleted_at is null),'[]')
 );
end $$;
revoke all on function app_private.work_collaboration(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.work_collaboration(uuid,uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
