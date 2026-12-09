# Vitral 2.0

**Vitral** é um produto independente e agnóstico composto por dois pilares integrados:

1. **Core de Equipe Genérica Plugável (`@vitral/core`, `@vitral/adapters`, `@vitral/cli`):** orquestração multi-times Hub-and-Spoke (Orquestrador, Times de Entrega paralelos em worktrees e Núcleos Especializados somente leitura), ordens `ORD-XXXX` com bloqueio de colisão de repositórios, fila de aprovações humanas `APR-XXXX`, mural inter-times, regras versionadas e calibração dinâmica de modelos.
2. **Vitral 2.0 (`@vitral/sidecar`, `@vitral/ui`):** centro de comando visual em tempo real via HTTP/SSE, com suporte condicional automático ao Swarm nativo do Antigravity.

## Pré-requisitos

- Node.js 22+ e npm 10+
- Git

## Primeiro Uso (Ambiente Local)

```bash
git clone https://github.com/igorgmassi/vitral.git
cd vitral
npm install
npm run build
npm test
npm start
```

No Windows, também é possível iniciar o painel diretamente com `vitral.cmd` após o build. O servidor sobe por padrão em `http://127.0.0.1:5200` (porta configurável em `~/.vitral/config.json`).

## Visões e Recursos da Interface

- **Torre de Comando Espacial:** topologia viva Hub-and-Spoke com zoom/pan, estados reais dos agentes/times, cards expansíveis no hover e menu de **Customização** ao vivo (conexões ao Orquestrador em modo `hover`, `solida`, `pulso`, `tracejada` ou `oculta`; layouts `hub-lateral`, `orbital` ou `grade`; escala de fonte; fundo espacial e animações).
- **Dock Operacional Expansível:** barra inferior fixa que expande suavemente ao passar o mouse (ou quando fixada) para acesso rápido sem poluir a tela.
- **Documentos Favoritos em Pop-up:** documentos fixados na barra superior abrem em modal sobre a visão atual com suporte a `.html`, imagens (`.png`, `.jpg`, `.svg` com controle de zoom), `.md` e `.json`.
- **Esteira de Ordens (`ORD`) e Worktrees:** acompanhamento detalhado das ordens, branches, worktrees e alertas de colisão de repositórios.
- **Central de Aprovações (`APR`):** fila destacada para decisões humanas com contexto e recomendação técnica.
- **Radar Git, Biblioteca & Docs, Evidências e Mural/Governança:** visões integradas para diffs/branches locais, documentação e arquivos do projeto, prévia de evidências e histórico de mensagens/regras.

## Anexar a Qualquer Projeto em Menos de 2 Minutos

Na raiz de um repositório único ou de uma pasta com múltiplos repositórios:

```bash
node packages/cli/dist/src/cli.js attach --caminho /caminho/do/projeto
```

Opções úteis:
- `--modo hibrido` (padrão): cria um manifesto leve `.vitral/projeto.json` e mantém todo o estado operacional (`ordens/`, `aprovacoes.json`, `mural.md`, `evidencias/`) isolado em `~/.vitral/projetos/<slug>/`.
- `--modo externo`: mantém 100% dos arquivos fora do repositório-alvo (`~/.vitral/projetos/<slug>/projeto.json`).
- `--board local-markdown|github` e `--autonomia local-apenas|pr-assistido`.

Para subir o painel standalone no navegador (porta padrão `5200`, configurável em `~/.vitral/config.json`):

```bash
node packages/cli/dist/src/cli.js serve --abrir
```

## Empacotar e Instalar como Plugin do Antigravity (Opcional)

```bash
npm run build
npm run pack-plugin
npm run install-plugin
```

O bundle autocontido é instalado em `~/.gemini/config/plugins/vitral`. Consulte [docs/arquitetura.md](docs/arquitetura.md) e [docs/adaptadores.md](docs/adaptadores.md).
