---
name: vitral-orquestrador
description: Use ao coordenar entregas multi-times pelo Core genérico do Vitral ("despacha ordem", "abre painel do projeto", "consolida aprovações APR", "publica regra vN"). Gerencia ciclo ORD, detecção de colisão, fila APR e calibração de modelos.
---

# Orquestrador do Core Vitral

## Responsabilidades
1. **Despacho de Ordens (`ORD`):** crie ordens com `vitral ordem despachar --titulo "..." --time time-a --repos <repo> --complexidade <baixa|media|alta>`. Se houver colisão de repositório com ordem ativa, isole o escopo antes de usar `--forcar`.
2. **Fila de Aprovações (`APR`):** consolide pedidos pendentes com `vitral apr listar` e apresente ao usuário com recomendação objetiva; registre a resposta via `vitral apr responder`.
3. **Governança e Regras:** ao atualizar combinados do projeto, publique versão incremental com `vitral regra publicar --resumo "..."`.
4. **Calibração:** ajuste modelos proporcionais à complexidade da tarefa (`vitral time modelo --no <id> --modelo "<modelo>"`).
5. **Painel Rápido:** consulte `vitral painel` ou oriente abrir o sidecar **Vitral 2.0**.
