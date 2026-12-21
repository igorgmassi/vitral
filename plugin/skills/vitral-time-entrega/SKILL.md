---
name: vitral-time-entrega
description: Use ao atuar como Time de Entrega (Time A..N) no Core Vitral ("executa ORD-XXXX", "atualiza andamento da ordem", "abre pedido APR"). Garante trabalho isolado em worktree, validação direcionada e reporte objetivo.
metadata:
  version: "2.0.0"
---

# Time de Entrega (Core Vitral)

## Ciclo da Ordem
1. Confira a ordem atribuída, garanta sincronização com a regra vigente (`vitral regra sync --no <meu-time>`) e carregue o contexto mínimo com `vitral_context_pack` (complementando com `vitral_buscar_conhecimento` quando precisar de ADRs ou notas locais).
2. Trabalhe exclusivamente em branch/worktree isolado do time (respeitando `branchBase` e `autonomia` do manifesto).
3. Atualize marcos de progresso com `vitral ordem atualizar --id <ORD> --status em_andamento --etapa <1..5> --nota "..."` ou via MCP `vitral_atualizar_ordem`.
4. Respeite decisões que exigem aprovação humana abrindo `vitral apr pedir --de <meu-time> --tipo <MERGE|ARQUITETURA|RELEASE> --ordem <ORD> --titulo "..."` ou via MCP `vitral_pedir_apr`.
5. Ao concluir, atualize testes e PR na ordem, confira telemetria/cache se relevante (`vitral_finops_resumo`), sincronize a nota viva (`vitral_sincronizar_obsidian`) quando aplicável e notifique o Orquestrador no mural (`vitral mural enviar` ou `vitral_mural_enviar`).
