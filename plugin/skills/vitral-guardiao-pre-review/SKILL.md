---
name: vitral-guardiao-pre-review
description: Use antes de abrir PR ou acionar revisão independente no Vitral. Executa guardrails mecânicos rápidos (rg / ast-grep) no diff para eliminar violações de stack, segurança e higiene antes da revisão humana ou por outro agente.
metadata:
  version: "1.0.0"
---

# Guardião Pré-Review (`vitral-guardiao-pre-review`)

Elimina achados mecânicos diretamente sobre os arquivos alterados **antes** de pedir revisão independente, reduzindo rodadas e consumo de tokens.

## Como Executar no Diff

1. Liste apenas os arquivos alterados em relação à branch base (substitua `<base>` pela `branchBase` do projeto):
   ```bash
   git diff --name-only --diff-filter=ACMR <base>...HEAD
   ```
2. Aplique os padrões da stack tocada usando `rg -n` (ou `ast-grep` quando instalado) somente sobre essa lista.
3. Corrija toda violação confirmada antes de abrir PR ou solicitar revisão.

```bash
ARQS=$(git diff --name-only --diff-filter=ACMR <base>...HEAD)
```

## Guardrails por Stack

### `.NET`
- **SQL interpolado ou concatenado:** `rg -n '\$".*(SELECT|INSERT|UPDATE|DELETE)|"(SELECT|INSERT|UPDATE|DELETE).*\+' -- $ARQS` → usar bind parameters.
- **Tipos de data / driver inseguros:** `rg -n 'DbType\.DateTime2|DateTime\.Now\b' -- $ARQS` → confirmar compatibilidade do driver e preferir UTC explícito.
- **Cliente HTTP sem factory:** `rg -n 'new\s+HttpClient\s*\(' -- $ARQS` → injetar via `IHttpClientFactory`.
- **`catch` vazio:** `ast-grep --pattern 'catch { }' --lang csharp` ou `rg -n 'catch\s*(\([^)]*\))?\s*\{\s*\}' -- $ARQS` → tratar ou relançar com contexto.
- **Dados sensíveis em logs:** `rg -n '(Log(Debug|Information|Warning|Error)|Console\.WriteLine).*(cpf|cnpj|email|senha|token|secret|authorization|cartao)' -i -- $ARQS` → mascarar ou remover.

### `React / TypeScript`
- **HTML inseguro:** `rg -n 'dangerouslySetInnerHTML' -- $ARQS` → sanitizar ou usar renderização declarativa.
- **Tipagem frouxa:** `rg -n ':\s*any\b|\bas\s+any\b' -- $ARQS` → tipar explicitamente ou justificar na revisão.
- **Armazenamento sensível no navegador:** `rg -n '(localStorage|sessionStorage)\.setItem.*(token|jwt|cpf|email|senha|cartao|secret)' -i -- $ARQS` → evitar persistência sensível no client.
- **Handlers sem tratamento de erro:** revisar `async` handlers, `fetch(...)` e `.then(` sem `try/catch` ou `.catch(`.
- **Acessibilidade básica:** verificar botões apenas com ícone sem `aria-label`, campos sem `<label>`/`htmlFor` e imagens sem `alt` (`rg -n '<button|<input|<img' -- $ARQS`).

### `Flutter / Dart`
- **Vazamento de recursos (`dispose`):** `rg -n '(TextEditingController|FocusNode|AnimationController|ScrollController|Timer|StreamSubscription|addListener)\(' -- $ARQS` → confirmar `dispose()`, `cancel()` ou `removeListener()`.
- **`BuildContext` após `await`:** inspecionar funções `async` que usam `context` depois de `await` sem guarda `if (!mounted) return;`.
- **Tokens e strings fora do Design System:** `rg -n 'Color\(0x|Colors\.|fontSize:\s*[0-9]' -- $ARQS` → reutilizar tema e componentes do Design System do projeto.
- **Logs com dados pessoais:** `rg -n '(debugPrint|print|log)\(.*(cpf|email|senha|token|cartao|telefone)' -i -- $ARQS` → mascarar antes de registrar.

### `SQL (Postgres / Oracle)`
- **Ausência de bind params:** procurar interpolação (`$`, `${`, `||` com variável externa) em queries dinâmicas.
- **`SELECT *` em consulta crítica:** `rg -ni 'select\s+\*' -- $ARQS` → listar colunas explícitas.
- **`DELETE` / `UPDATE` sem `WHERE`:** `rg -ni '\b(delete\s+from|update\s+\S+\s+set)\b' -- $ARQS` → validar cláusula `WHERE` em todo DML.
- **Migrations destrutivas:** `rg -ni '\b(drop\s+table|drop\s+column|truncate\s+table|alter\s+table.*drop)\b' -- $ARQS` → exigir proteção, backup e aprovação humana (`APR`).

### `Segurança / Higiene Geral`
- **Segredos e tokens em texto claro:** `rg -ni '(bearer\s+[a-z0-9._-]{16,}|api[_-]?key\s*[:=]|password\s*[:=]|secret\s*[:=]|private\s+key)' -- $ARQS` → mover para cofre ou variável de ambiente.
- **Dados reais em fixtures/logs:** conferir ausência de CPF, e-mail, telefone ou cartão reais em diffs e testes.
- **Marcadores residuais:** `rg -n '\b(TODO|FIXME|HACK|XXX|console\.log|debugger)\b' -- $ARQS` → limpar artefatos temporários de depuração.

## Regra de Saída
- Execute também os testes direcionados após corrigir os achados.
- Se um item for falso positivo legítimo (ex.: migration já aprovada), documente a justificativa objetiva no resumo do PR.
