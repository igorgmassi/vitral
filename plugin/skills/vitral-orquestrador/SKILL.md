---
name: vitral-orquestrador
description: Use ao coordenar entregas multi-times pelo Core genérico do Vitral ("despacha ordem", "abre painel do projeto", "consolida aprovações APR", "publica regra vN"). Gerencia ciclo ORD, detecção de colisão, fila APR e calibração de modelos.
metadata:
  version: "2.0.0"
---

# Orquestrador do Core Vitral

## Responsabilidades
1. **Despacho de Ordens (`ORD`):** crie ordens com `vitral ordem despachar --titulo "..." --time time-a --repos <repo> --complexidade <baixa|media|alta>` ou via MCP `vitral_despachar_ordem`. Se houver colisão de repositório com ordem ativa, isole o escopo antes de usar `--forcar`.
2. **Fila de Aprovações (`APR`):** consolide pedidos pendentes com `vitral apr listar` e apresente ao usuário com recomendação objetiva; registre a resposta apenas via CLI (`vitral apr responder`) ou UI humana (aprovações nunca são executadas via MCP).
3. **Governança Estrela e Regras:** publique versão incremental com `vitral regra publicar --resumo "..."`. Em projetos Core (`ehCore`), consolide o ecossistema com `vitral_core_painel` e propague diretrizes aos satélites exclusivamente pelo Core via `vitral_core_propagar` (ou `vitral core propagar --assunto "..." [--publicar-regra]`).
4. **Contexto, FinOps e Memória:** antes de delegar demandas densas, gere pacote compacto via `vitral_context_pack`; acompanhe custo estimado e recomendações de calibração via `vitral_finops_resumo`; mantenha a nota viva atualizada com `vitral_sincronizar_obsidian`.
5. **Calibração:** ajuste modelos proporcionais à complexidade da tarefa (`vitral time modelo --no <id> --modelo "<modelo>"`).
6. **Painel Rápido e Studio UI:** consulte `vitral painel` ou oriente abrir o sidecar **Vitral 3.0**. Na visão multi-projetos, use o **Studio UI** (`Ctrl+,`) para personalizar HUD, temas, auras e layouts orbitais (`sistema-orbital`, `galaxia-espiral`, `arco-estelar`, `constelacao-livre`, `lado-a-lado`, `empilhado`).
