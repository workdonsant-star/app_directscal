-- Valide a referência declarada sem acessar o endereço, inclusive em propostas anteriores.
create function app_private.valid_project_review(p_answer text)
returns boolean language plpgsql immutable strict security invoker set search_path='' as $$
declare
  link text;
  parts text[];
  host text;
begin
  if length(p_answer)>2000 or p_answer!~*'^revis[ãÃ]o ' then return false; end if;
  link:=substr(p_answer,9);
  if left(link,1)='<' and right(link,1)='>' then link:=substr(link,2,length(link)-2); end if;
  if link~'[[:space:][:cntrl:]<>"|\\]' or strpos(regexp_replace(link,'%[a-fA-F0-9]{2}','','g'),'%')>0 then
    return false;
  end if;
  parts:=regexp_match(link,'^https://(\[[a-f0-9:.]+\]|[a-z0-9.-]+)(?::([0-9]{1,5}))?(?:[/?#].*)?$','i');
  if parts is null or parts[2]::int not between 1 and 65535 then return false; end if;
  host:=parts[1];
  if left(host,1)='[' then
    return family(substr(host,2,length(host)-2)::inet)=6;
  elsif host~'^[0-9.]+$' then
    return host~'^[0-9]{1,3}(\.[0-9]{1,3}){3}$' and family(host::inet)=4;
  end if;
  return length(host)<=253 and host~*'^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$';
exception when invalid_text_representation then return false;
end $$;
revoke all on function app_private.valid_project_review(text) from public,anon,authenticated;
grant execute on function app_private.valid_project_review(text) to service_role;

do $migration$
declare
  definition text:=pg_get_functiondef('app_private.project_reply(uuid,uuid,boolean)'::regprocedure);
  change record;
begin
  for change in select * from (values
    ($old$answer~*'^revis[ãÃ]o (https://[^[:space:]<>]+|<https://[^[:space:]<>]+>)$'$old$,
     $new$app_private.valid_project_review(answer)$new$),
    ($old$if upper(answer)='CONFIRMO' and c.state='confirmar' and exists($old$,
     $new$if upper(answer)='CONFIRMO' and c.state='confirmar'
   and (c.decision<>'revisao' or app_private.valid_project_review(c.proposal)) and exists($new$)
  ) as changes(anchor,replacement) loop
    if cardinality(string_to_array(definition,change.anchor))<>2 then raise exception 'Versão incompatível de project_reply'; end if;
    definition:=replace(definition,change.anchor,change.replacement);
  end loop;
  execute definition;
end $migration$;
