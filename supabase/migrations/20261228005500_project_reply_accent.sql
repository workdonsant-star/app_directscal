-- Em LC_CTYPE=C, ~* não equipara Ã e ã. Preserve o relato e o link originais.
do $migration$
declare
  original text := pg_get_functiondef('app_private.project_reply(uuid,uuid,boolean)'::regprocedure);
  prefix constant text := $pattern$answer~*'^revisão $pattern$;
begin
  -- O reconhecimento e a classificação precisam aceitar exatamente o mesmo comando.
  if cardinality(string_to_array(original, prefix)) <> 3 then
    raise exception 'Definição inesperada de project_reply';
  end if;
  execute replace(original, prefix, $pattern$answer~*'^revis[ãÃ]o $pattern$);
end
$migration$;
