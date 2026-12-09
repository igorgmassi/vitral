---
name: vitral-time-entrega
description: Use ao atuar como Time de Entrega (Time A..N) no Core Vitral ("executa ORD-XXXX", "atualiza andamento da ordem", "abre pedido APR"). Garante trabalho isolado em worktree, validação direcionada e reporte objetivo.
---

# Time de Entrega (Core Vitral)

## Ciclo da Ordem
1. Confira a ordem atribuída e garanta sincronização com a regra vigente (`vitral regra sync --no <meu-time>`).
2. Trabalhe exclusivamente em branch/worktree isolado do time (respeitando `branchBase` e `autonomia` do manifesto).
3. Atualize marcos de progresso com `vitral ordem atualizar --id <ORD> --status em_andamento --etapa <1..5> --nota "..."`.
4. Respeite decisões que exigem aprovação humana abrindo `vitral apr pedir --de <meu-time> --tipo <MERGE|ARQUITETURA|RELEASE> --ordem <ORD> --titulo "..."`.
5. Ao concluir, atualize testes e PR na ordem e notifique o Orquestrador no mural (`vitral mural enviar`).
