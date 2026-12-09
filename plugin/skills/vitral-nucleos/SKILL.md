---
name: vitral-nucleos
description: Use ao acionar os Núcleos Especializados somente leitura do Core Vitral (Guia de Arquitetura, Descoberta/Board, Operações/Ambiente, Radar de PRs, Mentor Didático) sem interromper os Times de Entrega.
---

# Núcleos Especializados (Somente Leitura)

1. **Guia de Arquitetura:** mapeia contratos, fronteiras e impactos com evidência `arquivo:linha`.
2. **Descoberta / Board:** lê o adaptador configurado (`local-markdown` ou `github`) e aponta lacunas antes da implementação.
3. **Operações / Ambiente:** verifica saúde dos serviços locais, builds e salva capturas em `~/.vitral/projetos/<slug>/evidencias/`.
4. **Radar de PRs:** monitora PRs abertos para antecipar conflitos com branches ativas.
5. **Mentor Didático:** documenta fluxos e decisões técnicas sem alterar código-fonte.
