# Consulta local da Meta

GET de desenvolvimento na mesma origem de loopback. O caminho mantém o escopo do cookie de Configurações. Revalide sessão de dono, organização e conta antes de ler anúncios. Projete apenas os campos de localMetaResult, sem cache. Não inclua este handler na distribuição da demo.

GET reúne as contas por ID e aceita lista=contas ou lista=destinos. POST multipart exige Origin exata, valida a conta e o conjunto e cria somente um anúncio pausado. Não repetir após incerteza. Ver mintlify/arquitetura.mdx.
