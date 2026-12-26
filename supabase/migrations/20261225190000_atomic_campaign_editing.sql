-- A visita não altera a versão editorial. Mesmo um ajuste só de campos altera a versão.
drop trigger if exists acquisition_campaigns_touch_updated_at on public.acquisition_campaigns;
create function app_private.touch_campaign_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;
revoke all on function app_private.touch_campaign_version() from public,anon,authenticated;
create trigger acquisition_campaigns_touch_updated_at
before update of module_id,name,source,status,token,public_path on public.acquisition_campaigns
for each row execute function app_private.touch_campaign_version();

-- A escrita direta contornaria a versão e a transação do formulário.
revoke insert,update,delete on public.acquisition_campaigns,public.acquisition_campaign_fields from anon,authenticated;
grant delete on public.acquisition_campaign_fields to service_role;
create function app_private.save_acquisition_campaign(p_actor uuid,p_create boolean,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  saved public.acquisition_campaigns;
  slug text := p_input->>'slug';
begin
  perform from public.organization_members where user_id=p_actor and role='superadmin' for share;
  if not found then raise sqlstate 'PT403'; end if;
  if jsonb_typeof(p_input->'fields') is distinct from 'array' or jsonb_array_length(p_input->'fields')=0
    then raise sqlstate 'PT400'; end if;
  if p_create then
    insert into public.acquisition_campaigns(id,module_id,name,source,status,token,public_path)
    values(p_input->>'id',p_input->>'moduleId',p_input->>'name',p_input->>'source',
      (p_input->>'status')::public.acquisition_campaign_status,slug,'/a/'||slug)
    returning * into saved;
  else
    select * into saved from public.acquisition_campaigns where id=p_input->>'id' for update;
    if not found then raise sqlstate 'PT404'; end if;
    if saved.updated_at is distinct from (p_input->>'updatedAt')::timestamptz then raise sqlstate 'PT409'; end if;
    update public.acquisition_campaigns set module_id=p_input->>'moduleId',name=p_input->>'name',
      source=p_input->>'source',status=(p_input->>'status')::public.acquisition_campaign_status,
      token=slug,public_path='/a/'||slug where id=saved.id returning * into saved;
    delete from public.acquisition_campaign_fields where campaign_id=saved.id;
  end if;
  insert into public.acquisition_campaign_fields(campaign_id,id,label,type,required,placeholder,options,order_index)
    select saved.id,f->>'id',f->>'label',(f->>'type')::public.acquisition_form_field_type,
      (f->>'required')::boolean,f->>'placeholder',nullif(f->'options','null'::jsonb),n-1
    from jsonb_array_elements(p_input->'fields') with ordinality as fields(f,n);
  return p_input || jsonb_build_object('updatedAt',saved.updated_at,'createdAt',saved.created_at,
    'publicPath',saved.public_path,'visits',saved.visits);
end;
$$;
revoke all on function app_private.save_acquisition_campaign(uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function app_private.save_acquisition_campaign(uuid,boolean,jsonb) to service_role;
