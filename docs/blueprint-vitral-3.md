# Blueprint Arquitetural — Vitral 3.0

## Visão Geral e Princípios
O **Vitral 3.0** evolui o Control Plane local-first multi-times em um ambiente operacional completo mantendo:
- **Núcleo enxuto e progressivo:** runtime principal em Node.js (`node:sqlite` + stdlib puro, zero dependência externa pesada no núcleo), com aceleradores opcionais sob demanda (ex.: Ollama local apenas quando a busca vetorial for ativada).
- **Isolamento físico por projeto:** toda persistência indexada de memória, telemetria e replay fica em `~/.vitral/projetos/<slug>/vitral.db`, separando estritamente dados pessoais de corporativos.
- **Governança humana preservada:** aprovações humanas (`APR`), promoções de release e alterações destrutivas permanecem exclusivas da UI/CLI — agentes consomem coordenação e leitura sem autoaprovar entregas.
- **100% local-first e agnóstico:** compatível com qualquer repositório, stack ou ferramenta de IA compatível com MCP.

---

## Topologia de Camadas (Alvo 3.0)

| Camada | Pacote / Local | Responsabilidade |
|---|---|---|
| Core & Domínio | `@vitral/core` | Manifestos, ciclo `ORD`/`APR`/Mural/Regras, sanitização PII/segredos, auto-sync Obsidian |
| Memória & Telemetria | `~/.vitral/projetos/<slug>/vitral.db` | Índice `FTS5`, vetores locais opcionais, trilha `OTel GenAI` e eventos de Replay |
| Servidor MCP | `@vitral/mcp` (`stdio`) | Exposição padronizada de tools e resources para múltiplos agentes de código |
| Sidecar HTTP/SSE | `@vitral/sidecar` | API local segura (`127.0.0.1`), streaming reativo, PWA push e terminal PTY sob token |
| Interface Executiva | `@vitral/ui` | Torre Espacial com grafo vivo, Esteira, Central APR, FinOps e modo Mobile PWA |

---

## Roadmap e Status de Entrega

| Onda | Escopo Principal | Status |
|---|---|---|
| **Onda 1** | Servidor `@vitral/mcp` (`stdio`, tools seguras) + Realce Vivo & Fios no Grafo da Torre | Entregue |
| **Onda 2A** | Memória Híbrida `vitral.db` (`node:sqlite` FTS5 + decaimento temporal + Ollama opcional) + Context Packer | Entregue |
| **Onda 2B** | Acesso Remoto `Tailscale Serve` + token de dispositivo (`~/.vitral/auth.json`) + PWA Mobile + Push (`VAPID`/`ntfy`/Telegram) | Entregue |
| **Onda 3A** | Terminal `tmux` embarcado no Vitral com proteção de token e máscara de segredos | Entregue |
| **Onda 3B** | FinOps & Spans `OTel GenAI` + Barra Replay Time-Travel na Torre Espacial | Entregue |
| **Onda 4** | Painel Core Consolidado (`APR` + `FinOps` globais, rastreio de sync de propagações e MCP do Core — 13 tools) | Entregue |

### Onda 1 — Protocolo MCP (`@vitral/mcp`) + Grafo Vivo na Torre
1. **Servidor MCP `stdio` (`@vitral/mcp`):**
   - Empacotado no plugin (`plugin/mcp_config.json` + `mcp-vitral.mjs`) e pronto para qualquer cliente MCP.
   - **Ferramentas de leitura e coordenação segura:**
     - `vitral_listar_projetos`, `vitral_estado_projeto`, `vitral_listar_ordens`, `vitral_buscar_conhecimento`
     - `vitral_despachar_ordem`, `vitral_atualizar_ordem`, `vitral_pedir_apr`, `vitral_mural_enviar`, `vitral_sincronizar_obsidian`
   - **Resources:** `vitral://projetos`, `vitral://projeto/<slug>/estado`, `vitral://projeto/<slug>/grafo`.
   - **Bloqueio de segurança:** `responder_apr` e edição de manifesto/fontes **não** são expostos via MCP.
2. **Realce Vivo no Grafo da Torre:**
   - Nós do grafo Obsidian correspondentes à `ORD`, worktree ou repositório em execução (`RUNNING`) recebem realce luminoso automático.
   - Ao passar o mouse ou selecionar um agente na Torre, fios sutis conectam o card do agente às notas relacionadas em segundo plano, com filtro rápido para destacar apenas a rede ligada ao agente.

### Onda 2A — Memória Híbrida Local (`vitral.db` + Context Packer + Ollama Opcional)
1. **Banco SQLite isolado por projeto (`~/.vitral/projetos/<slug>/vitral.db`):**
   - Tabelas relacionais + índice `FTS5` para busca instantânea em notas, ADRs, ordens e mural.
   - Mecanismo de *trust decay* ponderando notas recentes/vigentes acima de registros antigos substituídos.
2. **Context Packer automático por `ORD`:**
   - Ao despachar ou consultar uma ordem, agrega automaticamente contrato, ADRs ligadas, últimos eventos e arquivos afetados em pacote compacto sem desperdício de contexto.
3. **Embeddings locais opcionais (Ollama):**
   - Quando Ollama estiver ativo na máquina (ex.: `nomic-embed-text` / `bge-m3`), habilita busca vetorial híbrida (`FTS5 + cosseno`) e sugestão automática de novos `[[wikilinks]]` sem nuvem.

### Onda 2B — Operação Remota Segura & PWA Mobile (`Tailscale Serve` + Push)
1. **Acesso remoto seguro:**
   - Sidecar continua ouvindo apenas em `127.0.0.1` e é publicado para dispositivos autorizados da tailnet via `tailscale serve` (HTTPS automático).
   - Mutações remotas (incluindo `APR` no celular) exigem token de dispositivo armazenado fora do Git em `~/.vitral/auth.json`.
2. **PWA Instalável + Notificações de `APR`:**
   - Manifest + Service Worker no `@vitral/ui` para uso fluido em smartphone.
   - Web Push local via chaves VAPID + adaptador plugável opcional para `ntfy` ou bot Telegram privado configurado em `~/.vitral/notificacoes.json`.

### Onda 3A — Terminal / `tmux` Embarcado no Vitral
1. Gaveta/aba de terminal web (`xterm.js` + ponte PTY conectada às sessões `tmux` locais via WebSocket autenticado pelo mesmo token de dispositivo).
2. Permite acompanhar ou intervir em sessões de desenvolvimento e builds no host principal diretamente pelo navegador remoto via Tailscale.

### Onda 3B — Observabilidade `OTel GenAI`, FinOps & Time-Travel
1. **Coleta de traces no `vitral.db` por projeto:**
   - Spans seguindo convenções semânticas GenAI (`gen_ai.agent.name`, tokens de entrada/saída/cache, latência, rodadas de revisão e custo estimado por `ORD`).
   - Recomendações automáticas de calibração de esforço/modelo com base no histórico real.
2. **Replay Time-Travel & Escala WebGL:**
   - Linha do tempo na Torre Espacial para reproduzir cronologicamente decisões, mudanças de estado e acendimento do grafo.
   - Transição opcional da camada de fundo para `Sigma.js + Graphology` (WebGL) quando um projeto ultrapassar centenas de nós simultâneos.

### Onda 4 — Painel Core Consolidado & MCP Completo (13 Tools)
1. **Painel Core Consolidado (`core-painel.ts` + `/api/core/painel`):**
   - Agrega projetos satélites, `APR`s pendentes, métricas FinOps globais e rastreio de sincronização de propagações emitidas pelo projeto Core (`ehCore: true`).
2. **Tools MCP complementares (`@vitral/mcp`):**
   - `vitral_context_pack`, `vitral_finops_resumo`, `vitral_core_painel` e `vitral_core_propagar`, completando as 13 tools `stdio` do ecossistema.
