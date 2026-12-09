# Arquitetura — Vitral 2.0

## Visão Geral do Monorepo

| Pacote | Responsabilidade | Runtime |
|---|---|---|
| `@vitral/core` | Schemas, detecção e anexação de projetos, motor `ORD`/`APR`/Mural/Regras, sanitização | Node stdlib puro |
| `@vitral/adapters` | Contrato `BoardAdapter` e adaptadores `local-markdown` e `github` | Node stdlib + `gh` opcional |
| `@vitral/cli` | Interface `vitral` para anexar projetos, operar ordens/APRs e iniciar o servidor | Node stdlib puro |
| `@vitral/sidecar` | Servidor HTTP + SSE (`/eventos`), API segura de governança, evidências e watcher Swarm | Node stdlib puro |
| `@vitral/ui` | Interface executiva Vitral 2.0 em React + TypeScript + Tailwind | Bundle estático (Vite) |

## Separação Core vs. Perfil do Projeto

- **Perfil do Projeto (`.vitral/projeto.json` ou `~/.vitral/projetos/<slug>/projeto.json`):** define repositórios, branch base, stacks, núcleos ativos, adaptador de board e política de autonomia.
- **Estado Vivo (`~/.vitral/projetos/<slug>/`):** concentra `registro-times.json`, `ordens/`, `aprovacoes.json`, `mensagens/`, `regras-changelog.md` e `evidencias/`. Nenhum artefato operacional polui o Git do projeto-alvo.

## Integração Condicional com Swarm Nativo

O módulo `swarm-watcher.ts` inspeciona diretórios `.system_generated/swarm/` (`members.json`, `plan.json`, `board.jsonl`, `logs/transcript.jsonl`), mascarando PII e segredos antes de transmitir pelo stream SSE. Quando nenhum `/swarm` estiver ativado, a interface permanece limpa sem ruído operacional.
