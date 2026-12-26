create table app_private.monthly_costs (
 organization_id uuid not null references public.organizations on delete cascade,
 month text not null check(month~'^20[0-9]{2}-(0[1-9]|1[0-2])$'),
 version integer not null check(version>0),
 actor uuid not null,
 reason text not null check(length(btrim(reason)) between 1 and 400),
 recorded_at timestamptz not null default clock_timestamp(),
 sheet jsonb not null check(sheet->>'month'=month and (sheet->>'capacityHours')::numeric>0),
 sources jsonb not null,
 primary key(organization_id,month,version)
);
alter table app_private.monthly_costs enable row level security;
revoke all on app_private.monthly_costs from public,anon,authenticated,service_role;
grant select,insert on app_private.monthly_costs to service_role;

create function app_private.monthly_costs(p_org uuid,p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 period text:=coalesce(p_input->>'month',p_input->'sheet'->>'month');
 current_sheet jsonb:=p_input->'sheet';
 previous app_private.monthly_costs;
 catalog jsonb;
begin
 perform from public.organization_members where organization_id=p_org and user_id=p_actor and role='cliente' for share;
 if not found or exists(select from public.organization_members where user_id=p_actor and role='superadmin') then raise sqlstate 'PT403'; end if;
 if current_sheet is not null then perform pg_advisory_xact_lock(hashtextextended(p_org::text||period,44)); end if;
 select jsonb_build_object(
   'people',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(u.name,'Participante')) order by m.user_id)
     from public.organization_members m join next_auth.users u on u.id=m.user_id
     where m.organization_id=p_org and not exists(select from public.organization_members a where a.user_id=m.user_id and a.role='superadmin')),'[]'),
   'products',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',title) order by id)
     from app_private.work_items where organization_id=p_org and kind='product'),'[]'),
   'offers',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',title,'product',product_id) order by id)
     from app_private.work_items where organization_id=p_org and kind='offer'),'[]'),
   'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',title,'offer',offer_id) order by id)
     from app_private.work_items where organization_id=p_org and kind='task'),'[]'),
   'editorial',(select jsonb_build_object('drafts',count(*),'generationMs',coalesce(sum(g.generation_ms),0),
      'reviews',count(g.review_minutes),'reviewMinutes',coalesce(sum(g.review_minutes),0),'corrections',coalesce(sum(g.corrections),0))
     from app_private.editorial_generation g join app_private.method_uses u using(organization_id,recommendation_id)
     where g.organization_id=p_org and to_char(u.created_at at time zone 'America/Sao_Paulo','YYYY-MM')=period)
 ) into catalog;
 if current_sheet is not null then
   select * into previous from app_private.monthly_costs where organization_id=p_org and month=period order by version desc limit 1;
   if previous.sheet is distinct from current_sheet or previous.sources is distinct from catalog then
     if coalesce(previous.version,0) is distinct from (p_input->>'revision')::int then raise sqlstate 'PT409'; end if;
     if exists(select from jsonb_array_elements(current_sheet->'expenses') r where
       (r->>'person' is not null and not catalog->'people' @> jsonb_build_array(jsonb_build_object('id',r->'person')))
       or (r->>'amount')::numeric<0 or (r->>'amount')::numeric<>trunc((r->>'amount')::numeric))
       or exists(select from jsonb_array_elements(current_sheet->'options') r where
          not catalog->'products' @> jsonb_build_array(jsonb_build_object('id',r->'product')) or (r->>'units')::int<1)
       or exists(select from jsonb_array_elements(current_sheet->'intervals') r where
          not catalog->'people' @> jsonb_build_array(jsonb_build_object('id',r->'person'))
          or not catalog->'tasks' @> jsonb_build_array(jsonb_build_object('id',r->'task'))
          or left(r->>'start',7)<>period or left(r->>'end',7)<>period or r->>'start'>=r->>'end')
       then raise sqlstate 'PT400'; end if;
     insert into app_private.monthly_costs(organization_id,month,version,actor,reason,sheet,sources)
       values(p_org,period,coalesce(previous.version,0)+1,p_actor,p_input->>'reason',current_sheet,catalog);
   end if;
 end if;
 return jsonb_build_object('sources',catalog,'versions',coalesce((select jsonb_agg(jsonb_build_object(
   'version',version,'recordedAt',recorded_at,'reason',reason,'sheet',sheet,'sources',sources) order by version desc)
   from app_private.monthly_costs where organization_id=p_org and month=period),'[]'));
end $$;
revoke all on function app_private.monthly_costs(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.monthly_costs(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
