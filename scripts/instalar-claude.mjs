import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const MARCADOR_INICIO = '<!-- VITRAL:START -->';
const MARCADOR_FIM = '<!-- VITRAL:END -->';

const TABELA_EQUIVALENCIA = `## Equivalência Antigravity ↔ Claude Code

| Antigravity | Claude Code | Uso no Vitral |
| --- | --- | --- |
| \`invoke_subagent\` | \`Agent\` | Delegar tarefas isoladas e subagentes por domínio |
| \`swarm\` | \`Agent Teams\` | Coordenação paralela multi-papéis com quadro e tarefas |
| \`send_message\` | \`SendMessage\` | Mensagens entre coordenador e agentes persistentes |
| \`run_workflow\` | subagente / pipeline | Fluxos encadeados em segundo plano |`;

function escreverAtomico(caminho, conteudo, modo) {
  const pasta = dirname(caminho);
  mkdirSync(pasta, { recursive: true });
  const tmp = join(pasta, `.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`);
  try {
    writeFileSync(tmp, conteudo, modo ? { encoding: 'utf8', mode: modo } : 'utf8');
    renameSync(tmp, caminho);
  } catch (err) {
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
    }
    throw err;
  }
}

function atualizarBlocoVitral(conteudoAtual, blocoNovo) {
  if (!conteudoAtual || !conteudoAtual.trim()) {
    return `${blocoNovo}\n`;
  }
  const idxInicio = conteudoAtual.indexOf(MARCADOR_INICIO);
  const idxFim = conteudoAtual.indexOf(MARCADOR_FIM);
  if (idxInicio !== -1 && idxFim !== -1 && idxFim > idxInicio) {
    const antes = conteudoAtual.slice(0, idxInicio);
    const depois = conteudoAtual.slice(idxFim + MARCADOR_FIM.length);
    return `${antes}${blocoNovo}${depois}`;
  }
  const base = conteudoAtual.endsWith('\n') ? conteudoAtual : `${conteudoAtual}\n`;
  return `${base}\n${blocoNovo}\n`;
}

function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    strict: false,
    options: {
      'home-dir': { type: 'string' },
      quiet: { type: 'boolean' },
    },
  });

  const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const homeAlvo = values['home-dir'] ? resolve(String(values['home-dir'])) : homedir();
  const skillsOrigem = join(raiz, 'plugin', 'skills');
  const rulesOrigem = join(raiz, 'plugin', 'rules', 'AGENTS.md');
  const mcpEntry = resolve(raiz, 'packages', 'mcp', 'dist', 'src', 'index.js');

  if (!existsSync(skillsOrigem)) {
    throw new Error(`Diretório de skills não encontrado: ${skillsOrigem}`);
  }
  if (!existsSync(rulesOrigem)) {
    throw new Error(`Arquivo de regras não encontrado: ${rulesOrigem}`);
  }
  if (!existsSync(mcpEntry)) {
    throw new Error(`Entry point do MCP não encontrado: ${mcpEntry}. Execute npm run build antes.`);
  }

  const claudeDir = join(homeAlvo, '.claude');
  const skillsDestino = join(claudeDir, 'skills');
  mkdirSync(skillsDestino, { recursive: true });

  const skillsCopiadas = [];
  for (const nome of readdirSync(skillsOrigem)) {
    const src = join(skillsOrigem, nome);
    if (!statSync(src).isDirectory()) continue;
    const dst = join(skillsDestino, nome);
    rmSync(dst, { recursive: true, force: true });
    cpSync(src, dst, { recursive: true, force: true });
    skillsCopiadas.push(nome);
  }

  const regrasVitral = readFileSync(rulesOrigem, 'utf8').trim();
  const blocoVitral = `${MARCADOR_INICIO}\n${regrasVitral}\n\n${TABELA_EQUIVALENCIA}\n${MARCADOR_FIM}`;
  const claudeMdPath = join(claudeDir, 'CLAUDE.md');
  const claudeMdAtual = existsSync(claudeMdPath) ? readFileSync(claudeMdPath, 'utf8') : '';
  const modoMd = existsSync(claudeMdPath) ? statSync(claudeMdPath).mode & 0o777 : undefined;
  escreverAtomico(claudeMdPath, atualizarBlocoVitral(claudeMdAtual, blocoVitral), modoMd);

  const claudeJsonPath = join(homeAlvo, '.claude.json');
  let configAtual = {};
  let modoJson = 0o600;
  if (existsSync(claudeJsonPath)) {
    modoJson = statSync(claudeJsonPath).mode & 0o777;
    const parsed = JSON.parse(readFileSync(claudeJsonPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`Conteúdo inválido em ${claudeJsonPath}: esperado objeto JSON.`);
    }
    configAtual = parsed;
  }

  const mcpServersAtual =
    configAtual.mcpServers &&
    typeof configAtual.mcpServers === 'object' &&
    !Array.isArray(configAtual.mcpServers)
      ? configAtual.mcpServers
      : {};

  const configNova = {
    ...configAtual,
    mcpServers: {
      ...mcpServersAtual,
      vitral: {
        command: 'node',
        args: [mcpEntry],
      },
    },
  };

  escreverAtomico(claudeJsonPath, `${JSON.stringify(configNova, null, 2)}\n`, modoJson);

  if (!values.quiet) {
    console.log(`Skills instaladas (${skillsCopiadas.length}) em ${skillsDestino}: ${skillsCopiadas.join(', ')}`);
    console.log(`Bloco Vitral atualizado em ${claudeMdPath}`);
    console.log(`MCP vitral configurado em ${claudeJsonPath} -> ${mcpEntry}`);
  }
}

main();
