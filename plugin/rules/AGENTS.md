# Regras Operacionais — Vitral (Core Multi-Times Agnóstico)

Estas regras aplicam-se **somente quando o workspace ativo estiver anexado no Vitral** (presença de `.vitral/projeto.json` ou registro correspondente em `~/.vitral/projetos.json`). Em projetos não anexados, este plugin permanece passivo para não interferir em outros fluxos ou plugins.

1. **Idioma e Limpeza:**
   - Respostas, ordens `ORD`, aprovações `APR`, commits e mensagens do mural em português (`pt-BR`).
   - Zero PII (CPF, e-mail, telefone, cartão), zero tokens/segredos e zero marca de IA em código, commits, mensagens ou documentos.

2. **Separação Core vs. Projeto:**
   - O manifesto declarativo descreve repositórios, branch base, adaptador de board e política de autonomia.
   - O estado operacional vivo permanece isolado em `~/.vitral/projetos/<slug>/`, sem poluir o Git dos repositórios anexados.

3. **Ordens (`ORD`), Colisões e Worktrees:**
   - Cada Time de Entrega atua em worktree isolado com prefixo próprio.
   - Nunca force colisão de repositório sem isolar explicitamente os módulos alterados e registrar o aviso na ordem.
   - Antes de iniciar nova ordem, confira se o nó está sincronizado com a versão vigente das regras.

4. **Aprovações Humanas (`APR`) e Governança:**
   - Decisões arquiteturais relevantes, merges (quando `exigirAprParaMerge` estiver ativo), promoções de release e operações externas destrutivas exigem registro na fila `APR` e autorização explícita do usuário.
   - Quando `/swarm` estiver ativado na sessão, o Vitral integra o estado dos workers e do mural interno automaticamente sem exigir configuração adicional.

5. **Orquestrador Puro — Fire-and-Free:**
   - O Control Plane (Orquestrador) **apenas despacha, decide e consolida** (latência alvo `<= 2s`), sem executar `edit_file`, `write_file`, `run_command` (nem consultas de shell), `search_web` em lote ou leituras em cascata diretamente.
   - **Pipelines autônomos (`run_workflow`):** demandas multi-etapas encadeadas rodam em 1 único workflow ou subagente coordenador em background, evitando acordar o Orquestrador entre etapas.
   - **Subagentes persistentes (`send_message`):** reutilize slots especializados aquecidos por domínio (`pesquisador`, `engenharia`, `curador-obsidian`, `ops-entrega`, `verificador-ui`) em vez de recriar subagentes do zero, preservando cache de contexto.
   - **Fire-and-Free e silêncio intermediário:** despache em 1 turno e libere o chat imediatamente; executores só notificam o Orquestrador ao concluir ou ao bloquear por decisão humana.

6. **Compatibilidade Híbrida (Antigravity ↔ Claude Code):**
   - Use `npm run install-claude` para sincronizar skills, bloco de regras delimitado em `~/.claude/CLAUDE.md` e `mcpServers.vitral` em `~/.claude.json`.
   - Equivalência de ferramentas: `invoke_subagent` ↔ `Agent`, `swarm` ↔ `Agent Teams`, `send_message` ↔ `SendMessage`, `run_workflow` ↔ subagente/pipeline.
