---
name: vitral-nucleos
description: Use ao acionar os Núcleos Especializados somente leitura do Core Vitral (Guia de Arquitetura, Descoberta/Board, Operações/Ambiente, Radar de PRs, Mentor Didático) sem interromper os Times de Entrega.
metadata:
  version: "2.0.0"
---

# Núcleos Especializados (Somente Leitura)

1. **Guia de Arquitetura:** mapeia contratos, fronteiras e impactos com evidência `arquivo:linha`, apoiado pelas tools MCP `vitral_buscar_conhecimento` e `vitral_context_pack`.
2. **Descoberta / Board:** lê o adaptador configurado (`local-markdown` ou `github`) e o estado via `vitral_estado_projeto` / `vitral_listar_ordens`, apontando lacunas antes da implementação.
3. **Operações / Ambiente:** verifica saúde dos serviços locais, telemetria (`vitral_finops_resumo` / `vitral_core_painel`) e salva capturas em `~/.vitral/projetos/<slug>/evidencias/`.
4. **Radar de PRs:** monitora PRs abertos para antecipar conflitos com branches ativas.
5. **Mentor Didático:** documenta fluxos e decisões técnicas sem alterar código-fonte e atualiza a nota viva de estado quando solicitado via `vitral_sincronizar_obsidian`.

## Tools MCP Recomendadas (Leitura)
- `vitral_listar_projetos`, `vitral_estado_projeto`, `vitral_listar_ordens`
- `vitral_buscar_conhecimento`, `vitral_context_pack`
- `vitral_finops_resumo`, `vitral_core_painel`
- `vitral_sincronizar_obsidian` (atualiza apenas a nota viva configurada no manifesto)
