# Adaptadores de Board — Vitral 3.0

Todo adaptador implementa a interface `BoardAdapter` definida em `packages/adapters/src/index.ts`:

```ts
export interface BoardAdapter {
  readonly nome: string;
  listarItens(config: ConfiguracaoBoard): Promise<ItemBoard[]>;
  obterResumo(config: ConfiguracaoBoard): Promise<{ abertos: number; concluidos: number; detalhe: string }>;
}
```

## Adaptadores Inclusos no MVP

1. **`local-markdown`:** lê checklists `- [ ]` e `- [x]` em `board.md`, `TODO.md` ou no arquivo interno `~/.vitral/projetos/<slug>/board.md`. Zero dependências externas.
2. **`github`:** consulta issues abertas via `gh issue list --json ...` dentro do repositório configurado, degradando sem erro caso `gh` não esteja instalado ou autenticado.

## Como Adicionar um Novo Adaptador (Jira, Linear, Azure DevOps)

1. O tipo `TipoAdaptadorBoard` em `packages/core/src/types.ts` já reserva `'azure-devops'`, `'jira'` e `'linear'` (adicione outro identificador se necessário).
2. Crie a classe implementando `BoardAdapter` em `packages/adapters/src/`.
3. Registre o novo caso em `criarAdaptadorBoard` em `packages/adapters/src/index.ts`.
