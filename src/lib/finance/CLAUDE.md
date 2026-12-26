# Domínio do caixa da DSC

`model.ts` define o contrato local versionado. `statement-csv.ts` interpreta o arquivo e valida o mapeamento. `statement.ts` consolida extratos sobrepostos. `cash-flow.ts` calcula o realizado a partir das movimentações conciliadas e o previsto após o último extrato. Valores são centavos inteiros e datas são dias civis ISO, com referência em São Paulo.

O armazenamento por conta de superadmin usa IndexedDB neste navegador. Importar, editar e remover são operações atômicas. Os backups JSON são validados antes de restaurar. Nenhum módulo transfere dados financeiros ao servidor ou consulta um banco externo.

## Uso e cálculos

- Use arquivos em reais da mesma conta bancária. O importador detecta vírgula, ponto e vírgula, tabulação ou barra vertical, aceita UTF-8, Windows-1252 e UTF-16 com BOM e sugere as colunas por título ou conteúdo. Reconhece datas ISO e locais, valores fracionários e centavos inteiros, valor com sinal, tipo em coluna própria e colunas separadas de crédito e débito.
- Quando necessário, ajuste separador, intervalo de registros, cabeçalho, colunas, ordem da data e formato e sentido dos valores. Confira amostra, totais e período antes de gravar. Registros inválidos no intervalo bloqueiam a importação do lote. Totais finais identificados sem data podem ser retirados da sugestão de intervalo.
- O identificador da transação e seu sinal distinguem os lançamentos. Em arquivos sem identificador, a deduplicação usa data, valor, descrição normalizada e a quantidade de ocorrências idênticas no arquivo. Use o mesmo formato nas importações sobrepostas.
- O saldo informado é o fechamento de uma data conferida no banco. O saldo de referência é a última data coberta por extrato ou a data informada, a mais recente entre elas. Se houver lacuna entre a data informada e a última data coberta, o sistema exibe o saldo como indisponível.
- A projeção começa no dia seguinte à referência. O planejamento aceita lançamentos avulsos, recorrências com intervalo em meses e parcelamentos. Vencimentos em dias inexistentes caem no último dia do mês. A simulação compara os saldos com e sem uma despesa, usando a reserva mínima cadastrada.
- A categorização não muda o valor bancário. Use a regra aprendida por descrição e direção para aplicar a categoria a futuras importações. A remoção de um extrato conserva os lançamentos ainda referenciados por outro.
- A opção Restaurar backup substitui o caixa local após confirmação. O arquivo contém os dados financeiros exportados e requer o mesmo cuidado do extrato bancário.
