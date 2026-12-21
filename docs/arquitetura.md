# Arquitetura — Vitral 3.0

## Visão Geral do Monorepo

| Pacote | Responsabilidade | Runtime |
|---|---|---|
| `@vitral/core` | Schemas, detecção/anexação, motor `ORD`/`APR`/Mural/Regras, `vitral.db` (`node:sqlite` FTS5), FinOps/Replay, `obsidian-sync`, `core-painel` e sanitização | Node stdlib + `node:sqlite` |
| `@vitral/adapters` | Contrato `BoardAdapter` e adaptadores `local-markdown` e `github` | Node stdlib + `gh` opcional |
| `@vitral/mcp` | Servidor MCP `stdio` com 13 tools e resources de leitura/coordenação (sem autoaprovação de `APR`) | Node stdlib puro |
| `@vitral/cli` | Interface `vitral` para anexar projetos, operar ordens/APRs/regras, memória, Core e iniciar o servidor | Node stdlib puro |
| `@vitral/sidecar` | Servidor HTTP + SSE (`/eventos`), API segura de governança, evidências, terminal `tmux`, push e watcher Swarm | Node stdlib puro |
| `@vitral/ui` | Interface executiva Vitral 3.0 em React + TypeScript + Tailwind com Studio UI e layouts orbitais | Bundle estático (Vite) |

## Separação Core vs. Perfil do Projeto

- **Perfil do Projeto (`.vitral/projeto.json` ou `~/.vitral/projetos/<slug>/projeto.json`):** define repositórios, branch base, stacks, núcleos ativos, adaptador de board e política de autonomia.
- **Estado Vivo (`~/.vitral/projetos/<slug>/`):** concentra `registro-times.json`, `ordens/`, `aprovacoes.json`, `mensagens/`, `regras-changelog.md`, `vitral.db` e `evidencias/`. Nenhum artefato operacional polui o Git do projeto-alvo.

## Evolução e Blueprint

O detalhamento das ondas de entrega (MCP, memória híbrida, acesso remoto Tailscale/PWA, `tmux`, FinOps/Replay e Painel Core consolidado) está documentado em [blueprint-vitral-3.md](blueprint-vitral-3.md).

## Integração Condicional com Swarm Nativo

O módulo `swarm-watcher.ts` inspeciona diretórios `.system_generated/swarm/` (`members.json`, `plan.json`, `board.jsonl`, `logs/transcript.jsonl`), mascarando PII e segredos antes de transmitir pelo stream SSE. Quando nenhum `/swarm` estiver ativado, a interface permanece limpa sem ruído operacional.
