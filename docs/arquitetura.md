# Arquitetura — Vitral 3.0

## Visão Geral do Monorepo

| Pacote | Responsabilidade | Runtime |
|---|---|---|
| `@vitral/core` | Schemas, detecção/anexação, motor `ORD`/`APR`/Mural/Regras, `vitral.db` (`node:sqlite` FTS5), FinOps/Replay, `obsidian-sync`, `core-painel` e sanitização | Node stdlib + `node:sqlite` |
| `@vitral/adapters` | Contrato `BoardAdapter` e adaptadores `local-markdown` e `github` | Node stdlib + `gh` opcional |
| `@vitral/mcp` | Servidor MCP `stdio` com 16 tools e resources de leitura/coordenação/governança (sem autoaprovação de `APR`) | Node stdlib puro |
| `@vitral/cli` | Interface `vitral` para anexar projetos, operar ordens/APRs/regras, memória, Core e iniciar o servidor | Node stdlib puro |
| `@vitral/sidecar` | Servidor HTTP + SSE (`/eventos`), API segura de governança, evidências, terminal `tmux`, push e watchers Swarm/Claude Code | Node stdlib puro |
| `@vitral/ui` | Interface executiva Vitral 3.0 em React + TypeScript + Tailwind com Studio UI e layouts orbitais | Bundle estático (Vite) |

## Separação Core vs. Perfil do Projeto

- **Perfil do Projeto (`.vitral/projeto.json` ou `~/.vitral/projetos/<slug>/projeto.json`):** define repositórios, branch base, stacks, núcleos ativos, adaptador de board e política de autonomia.
- **Estado Vivo (`~/.vitral/projetos/<slug>/`):** concentra `registro-times.json`, `ordens/`, `aprovacoes.json`, `mensagens/`, `regras-changelog.md`, `vitral.db` e `evidencias/`. Nenhum artefato operacional polui o Git do projeto-alvo.

## Evolução e Blueprint

O detalhamento das ondas de entrega (MCP, memória híbrida, acesso remoto Tailscale/PWA, `tmux`, FinOps/Replay e Painel Core consolidado) está documentado em [blueprint-vitral-3.md](blueprint-vitral-3.md).

## Skills Agnósticas Incluídas no Plugin (7)

| Skill | Foco |
|---|---|
| `vitral-attach` | Anexação de repositórios/workspaces (`hibrido` ou `externo`) |
| `vitral-orquestrador` | Orquestração pura, verificação pós-despacho, `ORD`/`APR` e propagação Core |
| `vitral-time-entrega` | Execução isolada, merge simulado, DoE mínimo e Padrão Ouro de revisão |
| `vitral-nucleos` | Núcleos Especializados em modo somente leitura |
| `vitral-guardiao-pre-review` | Guardrails mecânicos rápidos (`rg` / `ast-grep`) no diff |
| `vitral-higiene-contexto` | Poda de logs, leitura just-in-time e checkpoints enxutos (`250k`/`350k`/`450k`) |
| `vitral-arch-owasp` | Architecture Fitness, contrato/OpenAPI e checklist OWASP Top 10 |

## Integração Condicional Híbrida (Antigravity + Claude Code)

- **Antigravity:** o módulo `swarm-watcher.ts` inspeciona diretórios `.system_generated/swarm/` (`members.json`, `plan.json`, `board.jsonl`, `logs/transcript.jsonl`), mascarando PII e segredos antes de transmitir pelo stream SSE.
- **Claude Code:** o módulo `claude-watcher.ts` faz leitura `read-only` cacheada por `mtimeMs`/`size` em `~/.claude/` (`projects/*/*.jsonl`, `subagents/agent-*.jsonl`, `teams/*/config.json` e `tasks/*/*.json`), degradando graciosamente quando ausente, com isolamento estrito por `cwd`, normalização de modelos, soma de tokens/cache e resumo curto sanitizado de ferramentas (sem prompts completos). O instalador `scripts/instalar-claude.mjs` (`npm run install-claude`) copia skills, atualiza bloco delimitado em `CLAUDE.md` e mescla `mcpServers.vitral` em `~/.claude.json`.
- **Retenção visual na Torre:** `packages/ui/src/subagentes-filtro.ts` aplica o filtro configurável (`ativos`, `recentes-5m` padrão ou `ultimas-2h`) sobre cards, badges `+N sub`, contadores e Inspetor lateral.

## Central de Comando Mobile (`comando-mobile.ts` / `ComandoMobileDrawer.tsx`)

- **`GET /api/comando-mobile/status`:** leitura segura de capacidades (`tmuxDisponivel`, `sessoesTmux`, `antigravityCreateDisponivel`, `claudeCliDisponivel`, `projetosDisponiveis`), sem expor variáveis de ambiente ou tokens.
- **`POST /api/ordens/despachar`:** despacha ordem `ORD` sanitizada (protegida por `validarAcessoMutacaoRemota`) e sincroniza a nota viva.
- **`POST /api/comando-mobile`:** despacha comandos unificados nos modos `mural` (projeto único ou propagação Core para satélites), `ordem`, `tmux` (reaproveitando `terminal-tmux.ts` com sessões `orch-<slug>` validadas por regex) e `conversa` (grava diretriz no mural/nota viva e, se `ANTIGRAVITY_LS_ADDRESS` e `ANTIGRAVITY_CSRF_TOKEN` existirem no processo, aciona `POST http://$ANTIGRAVITY_LS_ADDRESS/product.v1.ConversationService/CreateConversation` com timeout curto e `Context Pack` opcional; caso contrário degrada graciosamente).
- **UI:** gaveta responsiva `ComandoMobileDrawer.tsx` acionada pelo botão `⚡ Comando` na HUD superior e por botão flutuante compacto no celular (`sm:hidden`), oculta durante o modo Catedral.
