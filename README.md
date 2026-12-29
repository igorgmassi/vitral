# Vitral 3.0

**Vitral** é um produto independente e agnóstico composto por três pilares integrados:

1. **Core de Equipe Genérica Plugável (`@vitral/core`, `@vitral/adapters`, `@vitral/cli`):** orquestração multi-times Hub-and-Spoke (Orquestrador, Times de Entrega paralelos em worktrees e Núcleos Especializados somente leitura), ordens `ORD-XXXX` com bloqueio de colisão de repositórios, fila de aprovações humanas `APR-XXXX`, mural inter-times, regras versionadas, governança estrela pelo projeto Core (`ehCore`), memória local SQLite FTS5 (`vitral.db`) e sincronização automática de nota viva.
2. **Servidor MCP (`@vitral/mcp`):** servidor `stdio` com 16 tools seguras de leitura, memória, contexto, governança (`verificar_regras`, `auditar_contexto`, `consultar_par`), FinOps, coordenação e propagação do Core (aprovações humanas permanecem exclusivas da UI/CLI).
3. **Centro de Comando Visual (`@vitral/sidecar`, `@vitral/ui`):** interface executiva em tempo real via HTTP/SSE, acesso remoto opcional (Tailscale + token por dispositivo + PWA/Push), terminal `tmux` embarcado e suporte híbrido automático ao Swarm nativo do Antigravity e às sessões/subagentes/Agent Teams do Claude Code.

## Pré-requisitos

- Node.js 22+ e npm 10+
- Git

## Primeiro Uso (Ambiente Local)

```bash
git clone https://github.com/igorgmassi/vitral.git
cd vitral
npm install
npm run build
npm test
npm start
```

No Windows, também é possível iniciar o painel diretamente com `vitral.cmd` após o build. O servidor sobe por padrão em `http://127.0.0.1:5200` (porta configurável em `~/.vitral/config.json`).

## Visões e Recursos da Interface

- **Torre de Comando Espacial:** topologia viva Hub-and-Spoke com zoom/pan, estados reais dos agentes/times, cards expansíveis no hover, filtro configurável de retenção visual de subagentes (`ativos`, `recentes-5m` padrão ou `ultimas-2h`) e **Studio UI** (`Ctrl+,`) ao vivo (conexões ao Orquestrador em modo `hover`, `solida`, `pulso`, `tracejada` ou `oculta`; layouts individuais `hub-lateral`, `arco-organico`, `orbital` ou `grade`; layouts multi-projetos `sistema-orbital`, `galaxia-espiral`, `arco-estelar`, `constelacao-livre`, `lado-a-lado` ou `empilhado`; auras circulares, escala de fonte, fundo espacial e animações).
- **Dock Operacional Expansível:** barra inferior fixa que expande suavemente ao passar o mouse (ou quando fixada) para acesso rápido sem poluir a tela.
- **Documentos Favoritos em Pop-up:** documentos fixados na barra superior abrem em modal sobre a visão atual com suporte a `.html`, imagens (`.png`, `.jpg`, `.svg` com controle de zoom), `.md` e `.json`.
- **Esteira de Ordens (`ORD`) e Worktrees:** acompanhamento detalhado das ordens, branches, worktrees e alertas de colisão de repositórios.
- **Central de Aprovações (`APR`):** fila destacada para decisões humanas com contexto e recomendação técnica.
- **Radar Git, Biblioteca & Docs, Evidências e Mural/Governança:** visões integradas para diffs/branches locais, documentação e arquivos do projeto, prévia de evidências e histórico de mensagens/regras.
- **Central de Comando Mobile (`⚡ Comando`):** gaveta mobile-first (bottom-sheet para uso com 1 mão no celular e painel lateral no desktop, oculta no modo Catedral) com modos **`Mural`**, **`ORD`**, **`tmux`** (sessões `orch-<slug>`, preview ao vivo `1.5s`, atalhos `Enter`/`Ctrl+C`) e **`Conversa`** (com `Context Pack` opcional e degradação graciosa para mural/nota viva). Rotas expostas no sidecar:
  - `GET /api/comando-mobile/status` (capacidades ao vivo sem expor segredos/tokens);
  - `POST /api/ordens/despachar` (protegida por token de dispositivo em acesso remoto);
  - `POST /api/comando-mobile` (executa `mural`, `ordem`, `tmux` ou `conversa`, protegida em acesso remoto).

## Anexar a Qualquer Projeto em Menos de 2 Minutos

Na raiz de um repositório único ou de uma pasta com múltiplos repositórios:

```bash
node packages/cli/dist/src/cli.js attach --caminho /caminho/do/projeto
```

Opções úteis:
- `--modo hibrido` (padrão): cria um manifesto leve `.vitral/projeto.json` e mantém todo o estado operacional (`ordens/`, `aprovacoes.json`, `mural.md`, `evidencias/`) isolado em `~/.vitral/projetos/<slug>/`.
- `--modo externo`: mantém 100% dos arquivos fora do repositório-alvo (`~/.vitral/projetos/<slug>/projeto.json`).
- `--board local-markdown|github` e `--autonomia local-apenas|pr-assistido`.

Para subir o painel standalone no navegador (porta padrão `5200`, configurável em `~/.vitral/config.json`):

```bash
node packages/cli/dist/src/cli.js serve --abrir
```

## Empacotar e Instalar como Plugin do Antigravity (Opcional)

```bash
npm run build
npm run pack-plugin
npm run install-plugin
```

O bundle autocontido é instalado em `~/.gemini/config/plugins/vitral` com as **7 skills agnósticas**:

- `vitral-attach`: detecção de repositórios e anexação ao Vitral (`hibrido` ou `externo`).
- `vitral-orquestrador`: coordenação pura (Fire-and-Free), verificação pós-despacho, fila `APR`, FinOps e propagação Core.
- `vitral-time-entrega`: ciclo da ordem `ORD`, merge simulado, DoE mínimo e Padrão Ouro de revisão (merge pelo autor).
- `vitral-nucleos`: operação dos Núcleos Especializados somente leitura.
- `vitral-guardiao-pre-review`: guardrails mecânicos rápidos (`rg` / `ast-grep`) no diff antes da revisão.
- `vitral-higiene-contexto`: poda de logs, leitura just-in-time e checkpoints enxutos nos limiares `250k`/`350k`/`450k`.
- `vitral-arch-owasp`: testes determinísticos de arquitetura, aderência a contrato/OpenAPI e checklist OWASP Top 10.

Comandos adicionais úteis da CLI incluem `vitral regras verificar`, `vitral contexto auditar`, `vitral consultar-par`, `vitral core propagar`, `vitral obsidian-sync`, `vitral memoria <reindexar|buscar|context-pack|sugestoes>` e `vitral auth token`.

## Integração Híbrida com Claude Code (Opcional)

Após `npm run build`, execute:

```bash
npm run install-claude
```

O instalador é idempotente e:
- copia as skills de `plugin/skills/*` para `~/.claude/skills/`;
- atualiza apenas o bloco `<!-- VITRAL:START --> ... <!-- VITRAL:END -->` em `~/.claude/CLAUDE.md` com as regras do Vitral e a tabela de equivalência Antigravity ↔ Claude Code (`invoke_subagent` ↔ `Agent`, `swarm` ↔ `Agent Teams`, `send_message` ↔ `SendMessage`, `run_workflow` ↔ subagente/pipeline);
- adiciona ou atualiza `mcpServers.vitral` em `~/.claude.json` preservando todas as demais chaves e servidores existentes.

Quando `~/.claude/` existe, o sidecar descobre em modo somente leitura sessões (`projects/*/*.jsonl`), subagentes (`subagents/agent-*.jsonl`) e Agent Teams (`teams/*/config.json` + `tasks/*/*.json`) com isolamento estrito por `cwd` e sanitização de atividade/tokens (sem expor prompts completos ou segredos).

Consulte [docs/arquitetura.md](docs/arquitetura.md), [docs/adaptadores.md](docs/adaptadores.md) e [docs/blueprint-vitral-3.md](docs/blueprint-vitral-3.md).
