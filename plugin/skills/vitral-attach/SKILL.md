---
name: vitral-attach
description: Use quando o usuário pedir para anexar o Vitral a um repositório ou pasta multi-repo ("anexa esse projeto no Vitral", "inicia o Vitral aqui", "configura a equipe genérica neste repo"). Detecta repositórios Git, branch base e stacks, gera o manifesto e registra o projeto no índice global do Vitral.
metadata:
  version: "2.0.0"
---

# Anexar Projeto ao Vitral (`vitral-attach`)

## Passos
1. Confira se já existe `.vitral/projeto.json` no workspace ou registro em `~/.vitral/projetos.json` (via CLI ou tool MCP `vitral_listar_projetos`).
2. Execute a CLI na raiz do projeto (ou informe `--caminho`):
   - Modo híbrido (manifesto leve no repo + estado em `~/.vitral/projetos/<slug>/`):
     `vitral attach --caminho . --modo hibrido`
   - Modo 100% externo (zero arquivos no repo):
     `vitral attach --caminho . --modo externo`
   - Adicione `--core` quando o projeto atuar como núcleo central (topologia estrela multi-projetos).
3. Confirme com o usuário a política de autonomia (`local-apenas` vs. `pr-assistido`) e o adaptador de board (`local-markdown` ou `github`).
4. Opcionalmente, vincule fontes externas (`vitral vincular --federacao <pasta> --evidencias <pasta> --documentos <p1,p2>`) e atualize a nota viva com `vitral obsidian-sync` ou a tool MCP `vitral_sincronizar_obsidian`.
5. Apresente o resumo com repositórios detectados, papéis ativos e como abrir o painel (`vitral serve` ou painel lateral **Vitral 3.0**). No **Studio UI** (`Ctrl+,`), o operador pode ajustar temas, HUD e layouts orbitais multi-projetos (`sistema-orbital`, `galaxia-espiral`, `arco-estelar`, `constelacao-livre`).
