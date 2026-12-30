# Face lift do Symbach: do protótipo ao app

Registro de 28/12/2026. Reúne o que o estudo decidiu, o que o app já tem e a ordem proposta de desenvolvimento. É proposta: nada descrito aqui foi implementado no app.

- Protótipo navegável: [`index.html`](index.html), versão 13, com dados fictícios.
- Regras visuais e de conteúdo: [`CLAUDE.md`](CLAUDE.md) desta pasta.

## Princípio

O Symbach precisa ser amado por quem gere e por quem executa. Os dois recebem prova: o colaborador, de que o trabalho dele é bom; o gestor, de que a operação anda sem que ele precise cobrar.

## Decisões do usuário

1. Hoje do gestor é uma lista por oferta, com régua de progressão. Sem cards, sem ilustração e sem agrupar por situação.
2. O filtro de oferta muda indicadores e lista juntos.
3. Os indicadores do gestor são produção contra capacidade e plano, conclusão, em dia contra atrasadas e decisões pendentes.
4. Hoje do time mostra ofertas da pessoa, atrasos, prioridades do dia e decisões do dia.
5. Tudo o que exige uma pessoa fica em Sua vez, em um box à esquerda da área de trabalho, aberto pela sidebar.
6. Cada esteira continua separada na sidebar.
7. O topo da sidebar traz a pessoa, a operação e o seletor de módulo. O rodapé traz só Configurações.
8. Analytics fica abaixo de Agentes e reúne os painéis existentes.
9. O colaborador recebe evidências incontestáveis de que o trabalho dele é bom.

## Hipóteses a confirmar

- Ordem das prioridades: atrasada, o que trava outra pessoa, o que vence hoje.
- Qualidade medida por peça aprovada sem voltar da revisão.
- Conclusão medida por iniciativas finalizadas sobre previstas até hoje.
- Produção contada por entregas.
- Comparar a pessoa somente com ela mesma, sem ranking entre colegas.
- O gestor vê as mesmas evidências que o colaborador.
- Fechamento da semana e aviso antecipado de atraso, descritos abaixo.

## O que o app já tem e o que falta

Leitura de contratos, migrações e documentação do repositório, sem consulta ao banco conectado.

| Parte do estudo | Base existente | Lacuna |
| --- | --- | --- |
| Prazo, responsável e etapa | `work-items.ts` e histórico em `work_events` | Sem lacuna para a primeira versão |
| Produção e capacidade | `work_capacity` e `work-overview.ts`: ofertas e criativos por mês | Não há capacidade por entregas nem plano de entregas por mês |
| Iniciativa por oferta | `initiative-projects.ts`, com tarefas das esteiras vinculadas | A iniciativa não tem vínculo direto e único com a oferta, nem etapas de progressão |
| Decisões | Comentários com `[Decisão]` registram decisões tomadas | Não há fila de decisões pendentes com destinatário e prazo |
| Prioridades do dia | Prazo, prioridade, impedimento em iniciativas e devolução com motivo | Não há tempo estimado por tarefa. A regra de quem depende de quem precisa ser definida |
| Aprovada de primeira | Devolução entre esteiras e histórico de etapas | A regra de contagem precisa ser definida e conferida com casos reais |
| Resultado do criativo | Situação do anúncio: Validado e Rejeitado | A autoria de copy e de vídeo precisa ser ligada à peça testada, sem depender do responsável atual |
| Teste de página | Nenhum registro encontrado | Falta guardar versões, volume, conversão e encerramento |
| Fala de colega | Comentários e respostas do Slack | Falta escolher a fala e obter consentimento de quem a escreveu |
| Visão do time | Papel `admin` com participação em cada esteira | Não há papel de colaborador. A visão pessoal precisa filtrar pela pessoa e não ampliar acesso |

## Ordem proposta

Cada fase é uma entrega própria, com contratos, testes e Mintlify, conforme o `AGENTS.md`.

### Fase 1. Navegação e Hoje do time

Usa dados que já existem. Troca a sidebar e cria a visão pessoal com atrasadas, para hoje, prioridades e ofertas. Não exibe tempo estimado, decisões pendentes nem material preparado pela IA.

- [ ] Uma pessoa vê somente tarefas em que é responsável, nas esteiras de que participa.
- [ ] Vencida, para hoje e sem prazo são classificadas corretamente no fuso da empresa.
- [ ] A mesma tarefa aparece uma vez, com o motivo da posição.
- [ ] Concluir a tarefa atualiza a lista e os números sem recarregar.
- [ ] Duas empresas e duas pessoas em sessões separadas não veem dados uma da outra.
- [ ] Rotas atuais e permissões por papel continuam funcionando.

### Fase 2. Hoje do gestor por oferta

Exige vincular a iniciativa a uma oferta e definir as etapas da régua.

- [ ] Toda iniciativa ativa pertence a uma oferta, com tratamento definido para as antigas.
- [ ] O filtro de oferta altera indicadores e lista, sem divergência de totais.
- [ ] A iniciativa atrasada mostra o motivo registrado e quem o registrou. Sem motivo, a tela informa isso.
- [ ] Listas com mais de 20 ofertas continuam legíveis em computador e celular.

### Fase 3. Seu trabalho

Começa por prazo, aprovada de primeira e criativo validado. Teste de página entra quando houver registro próprio.

- [ ] Toda evidência abre a origem, quem participou e o limite.
- [ ] Trocar o responsável depois da entrega não muda a autoria.
- [ ] Evidência sem registro de origem não aparece.
- [ ] A amostra usada fica visível ao lado de qualquer percentual.
- [ ] Nenhum texto elogioso é gerado por IA e não há ranking entre colegas.
- [ ] A pessoa pode contestar um registro. O fluxo ainda não está no protótipo.
- [ ] O tratamento de dados de desempenho passa por revisão de privacidade e LGPD antes da liberação.

### Fase 4. Sua vez

Cria a fila de decisões pendentes com destinatário, prazo, resposta e desfazer.

- [ ] Só a pessoa indicada responde, e a resposta fica registrada com autoria.
- [ ] Duas respostas simultâneas não se sobrescrevem.
- [ ] Gasto, publicação e exclusão exigem uma pessoa.

### Fase 5. Fechamento da semana do gestor

Página pronta na sexta-feira, ainda sem protótipo. Responde o que foi entregue e com que resultado, que atrasos foram evitados, o que foi resolvido sem o gestor, quem merece reconhecimento e o que pode dar errado na semana seguinte. O agradecimento do gestor vira evidência em Seu trabalho.

- [ ] Todo número abre os registros que o compõem.
- [ ] Atraso evitado só é contado quando há risco registrado antes do prazo e mudança posterior.
- [ ] O envio exige aprovação ou configuração explícita do dono.

### Fase 6. Aviso antecipado de atraso

Depende de histórico real suficiente. Começa sem avisar o gestor, comparando previsão e resultado.

- [ ] Acertos e alarmes falsos são medidos antes de qualquer aviso.
- [ ] O aviso mostra o motivo e uma saída possível.

## Fora desta proposta

Páginas completas de Ofertas, Rotinas, Memória, Coletas, Relatórios e Configurações. No protótipo, elas mostram apenas a intenção.
