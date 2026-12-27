# Download por ID

GET verifica sessão e organização antes de buscar bytes no bucket privado. Cabeçalhos usam attachment e no-store.

Gere filename somente em ASCII e preserve o nome original em filename* com codificação UTF-8, escapando também apóstrofo, asterisco e parênteses. Retire controles e separadores de caminho dos dois valores. Um travessão literal em filename impede construir a resposta HTTP. A regressão com um DOCX real está em supabase/tests/storage-journey.mjs.
