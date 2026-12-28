---
name: vitral-time-entrega
description: Use ao atuar como Time de Entrega (Time A..N) no Core Vitral ("executa ORD-XXXX", "atualiza andamento da ordem", "abre pedido APR"). Garante trabalho isolado em worktree, validação direcionada e reporte objetivo.
metadata:
  version: "2.1.0"
---

# Time de Entrega (Core Vitral)

## Ciclo da Ordem
1. Confira a ordem atribuída, garanta sincronização com a regra vigente (`vitral regra sync --no <meu-time>`) e carregue o contexto mínimo com `vitral_context_pack` (complementando com `vitral_buscar_conhecimento` quando precisar de ADRs ou notas locais).
2. Trabalhe exclusivamente em branch/worktree isolado do time (respeitando `branchBase` e `autonomia` do manifesto) e mantenha a janela enxuta seguindo `vitral-higiene-contexto`.
3. Atualize marcos de progresso com `vitral ordem atualizar --id <ORD> --status em_andamento --etapa <1..5> --nota "..."` ou via MCP `vitral_atualizar_ordem`.
4. Antes de pedir revisão independente:
   - Execute `vitral-guardiao-pre-review` no diff da branch e corrija violações mecânicas.
   - Quando alterar camadas, contratos ou rotas, valide o checklist de `vitral-arch-owasp`.
   - Rode **merge simulado executável** contra a base (`git merge --no-commit --no-ff <base>` → testes direcionados → `git merge --abort`).
   - Cubra o **DoE mínimo** (3 cenários negativos básicos): autenticação/permissão (`401`/`403`), validação de entrada (`400`/`422`) e conflito/estado (`404`/`409`).
5. Respeite decisões que exigem aprovação humana abrindo `vitral apr pedir --de <meu-time> --tipo <MERGE|ARQUITETURA|RELEASE> --ordem <ORD> --titulo "..."` ou via MCP `vitral_pedir_apr`.
6. Ao concluir, atualize testes e PR na ordem, confira telemetria/cache se relevante (`vitral_finops_resumo`), sincronize a nota viva (`vitral_sincronizar_obsidian`) quando aplicável e notifique o Orquestrador no mural (`vitral mural enviar` ou `vitral_mural_enviar`).

## Padrão Ouro de Revisão
- **Canal consolidado:** publique **1 única thread consolidada no PR** (zero flood) mais **espelho estruturado no card/issue** com veredito, placar, base/merge simulado, DoE, riscos e achados.
- **Alinhamento prévio:** apresente os pontos observados à pessoa responsável para alinhar o que realmente bloqueia **antes** de publicar voto ou comentário definitivo.
- **Calibração de severidade:** classifique em `Bloqueante`, `Importante` ou `Sugestão`; itens operacionais de pré-produção ou massa sintética sem dados reais entram como alertas/sugestões, nunca como bloqueio indevido.
- **Merge pelo autor:** o revisor independente nunca mescla PR alheio; após aprovação, **quem desenvolveu executa o merge**.
