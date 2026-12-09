---
name: vitral-attach
description: Use quando o usuário pedir para anexar o Vitral a um repositório ou pasta multi-repo ("anexa esse projeto no Vitral", "inicia o Vitral aqui", "configura a equipe genérica neste repo"). Detecta repositórios Git, branch base e stacks, gera o manifesto e registra o projeto no índice global do Vitral.
---

# Anexar Projeto ao Vitral (`vitral-attach`)

## Passos
1. Confira se já existe `.vitral/projeto.json` no workspace ou registro em `~/.vitral/projetos.json`.
2. Execute a CLI na raiz do projeto (ou informe `--caminho`):
   - Modo híbrido (manifesto leve no repo + estado em `~/.vitral/projetos/<slug>/`):
     `vitral attach --caminho . --modo hibrido`
   - Modo 100% externo (zero arquivos no repo):
     `vitral attach --caminho . --modo externo`
3. Confirme com o usuário a política de autonomia (`local-apenas` vs. `pr-assistido`) e o adaptador de board (`local-markdown` ou `github`).
4. Apresente o resumo com repositórios detectados, papéis ativos e como abrir o painel (`vitral serve` ou painel lateral **Vitral 2.0**).
