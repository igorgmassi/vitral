---
name: vitral-higiene-contexto
description: Use em sessões longas, ao executar comandos ruidosos (builds, testes, REST, diffs extensos) ou ao se aproximar de limiares de contexto (250k/350k/450k). Previne context rot com poda de logs, leitura just-in-time e checkpoints enxutos antes de compactação.
metadata:
  version: "1.0.0"
---

# Higiene de Contexto (`vitral-higiene-contexto`)

Mantém a janela de contexto enxuta e determinística, reduzindo perda de atenção (*context rot*) e custo de tokens sem perder rastreabilidade.

## 1. Poda de Logs Ruidosos
- Nunca despeje saídas integrais de builds, testes, chamadas REST ou `git diff` extensos diretamente na conversa.
- Redirecione comandos ruidosos para um arquivo temporário em `<pasta-scratch>/<etapa>.log` e leia apenas o resumo:
  ```bash
  <comando> > <pasta-scratch>/execucao.log 2>&1; CODE=$?
  echo "exit=$CODE"
  tail -n 30 <pasta-scratch>/execucao.log
  ```
- Em falhas, filtre apenas as linhas relevantes (`rg -n "error|FAIL|Exception" <pasta-scratch>/execucao.log | head -n 40`).

## 2. Leitura *Just-in-Time*
- Localize o símbolo ou trecho primeiro com `rg -n <termo> <arquivo-ou-pasta>`.
- Leia apenas a faixa necessária (`StartLine` e `EndLine`, idealmente `<= 150` linhas por chamada) em vez de carregar arquivos grandes inteiros.
- Carregue regras e guias específicos somente da stack ativa na tarefa atual.
- Prefira `vitral_context_pack` e `vitral_buscar_conhecimento` para recuperar decisões e contexto compacto antes de abrir múltiplos documentos.

## 3. Limiares de Rotação e Compactação
| Papel / Estado | Limiar | Ação recomendada |
|---|---|---|
| Núcleo somente leitura ocioso | `> 250k` tokens | Rotacionar sessão limpa preservando relatórios em disco |
| Orquestrador | `> 350k` tokens (ou fim de onda) | Salvar checkpoint enxuto e sugerir `/compact` |
| Time com Swarm ocioso | `> 450k` tokens | Sugerir `/compact` antes da próxima onda grande |

- Nunca rotacione um time com trabalho em andamento antes de concluir ou persistir o estado em disco.
- Acompanhe consumo e calibração de modelos com `vitral_finops_resumo`.

## 4. Checkpoint Enxuto (antes de `/compact`)
- Limite máximo: **`<= 30` linhas**, zero PII, zero tokens/segredos.
- Estrutura mínima:
  - **Objetivo ativo:** 1 linha com escopo e critério de pronto.
  - **Ordens / Frentes:** ID, branch/worktree, estado atual e último SHA ou resultado de teste.
  - **Bloqueios / APRs:** decisões humanas pendentes.
  - **Regras vigentes:** versão atual (`vN`) e último marco concluído.
  - **Próximo passo:** ação imediata na retomada.
