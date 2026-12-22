import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { anexarProjeto } from '@vitral/core';
import {
  descobrirAmbienteClaude,
  iniciarServidorSidecar,
  normalizarModeloClaude,
  type InstanciaSidecar,
} from '../src/index.js';

const RAIZ_REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../');

function tocarMtime(caminho: string, ms: number): void {
  const dt = new Date(ms);
  utimesSync(caminho, dt, dt);
}

describe('claude-watcher e instalador hibrido', () => {
  let homeTemp = '';
  let repoTemp = '';
  let brainTemp = '';
  let claudeTemp = '';
  let srv: InstanciaSidecar | null = null;
  const prevHome = process.env.VITRAL_HOME;
  const prevToken = process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;

  beforeEach(() => {
    homeTemp = mkdtempSync(join(tmpdir(), 'vitral-cl-home-'));
    repoTemp = mkdtempSync(join(tmpdir(), 'vitral-cl-repo-'));
    brainTemp = mkdtempSync(join(tmpdir(), 'vitral-cl-brain-'));
    claudeTemp = mkdtempSync(join(tmpdir(), 'vitral-cl-dir-'));
    process.env.VITRAL_HOME = homeTemp;
  });

  afterEach(async () => {
    if (srv) {
      await srv.fechar();
      srv = null;
    }
    process.env.VITRAL_HOME = prevHome;
    if (prevToken === undefined) delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    else process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN = prevToken;
    rmSync(homeTemp, { recursive: true, force: true });
    rmSync(repoTemp, { recursive: true, force: true });
    rmSync(brainTemp, { recursive: true, force: true });
    rmSync(claudeTemp, { recursive: true, force: true });
  });

  it('degrada graciosamente quando diretorio do Claude Code nao existe', () => {
    const res = descobrirAmbienteClaude({
      projetos: [{ slug: 'demo', caminhoRaiz: repoTemp, caminhosRepos: [repoTemp], versaoRegras: 'v1' }],
      claudeDir: join(claudeTemp, 'inexistente'),
    });
    assert.deepEqual(res.sessoesPorProjeto.get('demo'), []);
    assert.equal(res.subagentesPorSessao.size, 0);
    assert.equal(res.swarms.length, 0);
  });

  it('normaliza modelos Claude e extrai sessoes RUNNING/IDLE, tokens, subagentes e Agent Teams com isolamento estrito por cwd', async () => {
    assert.equal(normalizarModeloClaude('claude-opus-4-6'), 'Claude Opus');
    assert.equal(normalizarModeloClaude('claude-sonnet-4-5-20250929'), 'Claude Sonnet');
    assert.equal(normalizarModeloClaude('claude-haiku-4-5'), 'Claude Haiku');

    const repoA = join(repoTemp, 'proj-alfa');
    const repoB = join(repoTemp, 'proj-beta');
    const repoASub = join(repoA, 'apps', 'api');
    mkdirSync(repoASub, { recursive: true });
    mkdirSync(repoB, { recursive: true });

    anexarProjeto({ caminhoRaiz: repoA, nome: 'Proj Alfa', slug: 'proj-alfa', modo: 'externo' });
    anexarProjeto({ caminhoRaiz: repoB, nome: 'Proj Beta', slug: 'proj-beta', modo: 'externo' });

    const agora = Date.now();
    const iso = (deltaMs: number) => new Date(agora - deltaMs).toISOString();

    const projDirA = join(claudeTemp, 'projects', '-proj-alfa');
    const projDirB = join(claudeTemp, 'projects', '-proj-beta');
    const projDirPai = join(claudeTemp, 'projects', '-pai-neutro');
    mkdirSync(projDirA, { recursive: true });
    mkdirSync(projDirB, { recursive: true });
    mkdirSync(projDirPai, { recursive: true });

    const sidRun = 'aaaa1111-1111-4111-8111-111111111111';
    const arqRun = join(projDirA, `${sidRun}.jsonl`);
    writeFileSync(
      arqRun,
      [
        JSON.stringify({
          type: 'user',
          sessionId: sidRun,
          cwd: repoASub,
          gitBranch: 'feat/hibrido',
          slug: 'fluxo-hibrido',
          timestamp: iso(30_000),
          message: { role: 'user', content: 'prompt-privado-nao-vazar-token=abc123' },
        }),
        JSON.stringify({
          type: 'assistant',
          sessionId: sidRun,
          cwd: repoASub,
          timestamp: iso(15_000),
          message: {
            id: 'msg-1',
            role: 'assistant',
            model: 'claude-opus-4-6',
            stop_reason: null,
            content: [{ type: 'tool_use', name: 'Bash', input: { command: 'echo segredo-super-sensivel' } }],
            usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 50, cache_creation_input_tokens: 10 },
          },
        }),
        JSON.stringify({
          type: 'assistant',
          sessionId: sidRun,
          cwd: repoASub,
          timestamp: iso(10_000),
          message: {
            id: 'msg-1',
            role: 'assistant',
            model: 'claude-opus-4-6',
            stop_reason: 'tool_use',
            content: [{ type: 'tool_use', name: 'Edit', input: { file_path: '/segredo/arquivo.env' } }],
            usage: { input_tokens: 100, output_tokens: 45, cache_read_input_tokens: 300, cache_creation_input_tokens: 50 },
          },
        }),
        JSON.stringify({
          type: 'assistant',
          sessionId: sidRun,
          cwd: repoASub,
          timestamp: iso(5_000),
          message: {
            id: 'msg-2',
            role: 'assistant',
            model: 'claude-opus-4-6',
            stop_reason: 'tool_use',
            content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/tmp/foo.ts' } }],
            usage: { input_tokens: 50, output_tokens: 15, cache_read_input_tokens: 100, cache_creation_input_tokens: 0 },
          },
        }),
      ].join('\n'),
      'utf8',
    );
    tocarMtime(arqRun, agora - 5_000);

    const subDir = join(projDirA, sidRun, 'subagents');
    mkdirSync(subDir, { recursive: true });
    const arqSubRun = join(subDir, 'agent-pesq1.jsonl');
    writeFileSync(
      arqSubRun,
      [
        JSON.stringify({
          type: 'user',
          sessionId: sidRun,
          cwd: repoASub,
          timestamp: iso(20_000),
          message: { role: 'user', content: 'prompt-subagente-confidencial' },
        }),
        JSON.stringify({
          type: 'assistant',
          sessionId: sidRun,
          cwd: repoASub,
          timestamp: iso(8_000),
          message: {
            id: 'sub-m1',
            role: 'assistant',
            model: 'claude-sonnet-4-5-20250929',
            stop_reason: 'tool_use',
            content: [{ type: 'tool_use', name: 'Grep', input: { pattern: 'segredo-sub' } }],
          },
        }),
      ].join('\n'),
      'utf8',
    );
    writeFileSync(
      join(subDir, 'agent-pesq1.meta.json'),
      JSON.stringify({ agentType: 'Explore', description: 'Mapeando modulo' }),
      'utf8',
    );
    tocarMtime(arqSubRun, agora - 8_000);

    const arqSubIdle = join(subDir, 'agent-rev2.jsonl');
    writeFileSync(
      arqSubIdle,
      JSON.stringify({
        type: 'assistant',
        sessionId: sidRun,
        cwd: repoASub,
        timestamp: iso(600_000),
        message: {
          id: 'sub-m2',
          role: 'assistant',
          model: 'claude-haiku-4-5',
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: 'concluido-privado' }],
        },
      }),
      'utf8',
    );
    tocarMtime(arqSubIdle, agora - 600_000);

    const sidIdle = 'bbbb2222-2222-4222-8222-222222222222';
    const arqIdle = join(projDirA, `${sidIdle}.jsonl`);
    writeFileSync(
      arqIdle,
      JSON.stringify({
        type: 'assistant',
        sessionId: sidIdle,
        cwd: repoA,
        slug: 'sessao-concluida',
        timestamp: iso(10_000),
        message: {
          id: 'm-idle',
          role: 'assistant',
          model: 'claude-sonnet-4-5',
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: 'resposta-interna-nao-expor' }],
        },
      }),
      'utf8',
    );
    tocarMtime(arqIdle, agora - 10_000);

    const sidBeta = 'cccc3333-3333-4333-8333-333333333333';
    const arqBeta = join(projDirB, `${sidBeta}.jsonl`);
    writeFileSync(
      arqBeta,
      JSON.stringify({
        type: 'assistant',
        sessionId: sidBeta,
        cwd: repoB,
        slug: 'beta-isolada',
        timestamp: iso(4_000),
        message: {
          id: 'm-beta',
          role: 'assistant',
          model: 'claude-haiku-4-5',
          stop_reason: 'tool_use',
          content: [{ type: 'tool_use', name: 'Write' }],
        },
      }),
      'utf8',
    );
    tocarMtime(arqBeta, agora - 4_000);

    const sidPai = 'dddd4444-4444-4444-8444-444444444444';
    const arqPai = join(projDirPai, `${sidPai}.jsonl`);
    writeFileSync(
      arqPai,
      JSON.stringify({
        type: 'assistant',
        sessionId: sidPai,
        cwd: repoTemp,
        slug: 'nao-deve-vazar',
        timestamp: iso(2_000),
        message: {
          id: 'm-pai',
          role: 'assistant',
          model: 'claude-opus-4-6',
          stop_reason: 'tool_use',
          content: [{ type: 'tool_use', name: 'Bash' }],
        },
      }),
      'utf8',
    );
    tocarMtime(arqPai, agora - 2_000);

    const teamDir = join(claudeTemp, 'teams', 'time-alfa');
    const tasksDir = join(claudeTemp, 'tasks', 'time-alfa');
    mkdirSync(teamDir, { recursive: true });
    mkdirSync(tasksDir, { recursive: true });
    writeFileSync(
      join(teamDir, 'config.json'),
      JSON.stringify({
        name: 'time-alfa',
        description: 'Entrega paralela modulo A',
        leadSessionId: sidRun,
        cwd: repoA,
        members: [
          { agentId: 'lead-1', name: 'team-lead', agentType: 'team-lead', model: 'claude-opus-4-6' },
          { agentId: 'dev-1', name: 'dev-api', agentType: 'backend', model: 'claude-sonnet-4-5' },
          { agentId: 'rev-1', name: 'revisor', agentType: 'reviewer', model: 'claude-opus-4-6' },
        ],
      }),
      'utf8',
    );
    writeFileSync(
      join(tasksDir, '1.json'),
      JSON.stringify({ id: '1', subject: 'Implementar rota', status: 'in_progress', owner: 'dev-api', activeForm: 'Implementando rota' }),
      'utf8',
    );
    writeFileSync(
      join(tasksDir, '2.json'),
      JSON.stringify({ id: '2', subject: 'Publicar schema', status: 'completed', owner: 'dev-api' }),
      'utf8',
    );

    const teamSemProjetoDir = join(claudeTemp, 'teams', 'time-externo');
    mkdirSync(teamSemProjetoDir, { recursive: true });
    writeFileSync(
      join(teamSemProjetoDir, 'config.json'),
      JSON.stringify({
        name: 'time-externo',
        cwd: repoTemp,
        members: [{ agentId: 'ext-1', name: 'externo', agentType: 'worker', model: 'claude-haiku-4-5' }],
      }),
      'utf8',
    );

    delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    srv = await iniciarServidorSidecar({
      porta: 0,
      brainDirs: [brainTemp],
      claudeDir: claudeTemp,
    });

    const respAlfa = await fetch(`${srv.endereco}/api/estado?projeto=proj-alfa`);
    assert.equal(respAlfa.status, 200);
    const rawAlfa = await respAlfa.text();

    assert.equal(rawAlfa.includes('prompt-privado-nao-vazar'), false);
    assert.equal(rawAlfa.includes('segredo-super-sensivel'), false);
    assert.equal(rawAlfa.includes('prompt-subagente-confidencial'), false);
    assert.equal(rawAlfa.includes('segredo-sub'), false);
    assert.equal(rawAlfa.includes('resposta-interna-nao-expor'), false);
    assert.equal(rawAlfa.includes('nao-deve-vazar'), false);
    assert.equal(rawAlfa.includes('time-externo'), false);

    const snapAlfa = JSON.parse(rawAlfa) as {
      swarms: Array<{
        id: string;
        projetoSlug: string | null;
        situacao: string;
        grupos: Array<{ nome: string; feito: number; total: number }>;
        workers: Array<{ id: string; estado: string; modelo: string; foco: string }>;
      }>;
      projetosVivos: Array<{ slug: string; nos: Array<{ origemDescoberta?: string; nome: string }> }>;
      estado: {
        registro: {
          nos: Array<{
            id: string;
            origemDescoberta?: string;
            estado: string;
            modelo: string;
            swarmId: string | null;
            atividadeAtual?: string;
            tokens?: {
              entradaTotal: number;
              saidaTotal: number;
              cacheLeituraTotal: number;
              turnosTotal: number;
              taxaCachePct: number;
            };
            subagentes?: Array<{
              nome: string;
              tipoAgente: string;
              estado: string;
              modelo?: string;
              atividadeAtual?: string;
            }>;
          }>;
        };
      };
    };

    assert.equal(JSON.stringify(snapAlfa.estado).includes('beta-isolada'), false);
    assert.equal(JSON.stringify(snapAlfa.swarms).includes('beta-isolada'), false);
    const vivoAlfa = snapAlfa.projetosVivos.find(p => p.slug === 'proj-alfa');
    const vivoBeta = snapAlfa.projetosVivos.find(p => p.slug === 'proj-beta');
    assert.ok(vivoAlfa && vivoBeta);
    assert.equal(vivoAlfa.nos.some(n => n.nome.includes('beta-isolada')), false);
    assert.equal(vivoBeta.nos.some(n => n.nome.includes('fluxo-hibrido')), false);

    const claudeAlfa = snapAlfa.estado.registro.nos.filter(n => n.origemDescoberta === 'claude-code');
    assert.equal(claudeAlfa.length, 2);

    const noRun = claudeAlfa.find(n => n.id.includes('aaaa1111'));
    assert.ok(noRun);
    assert.equal(noRun.estado, 'RUNNING');
    assert.equal(noRun.modelo, 'Claude Opus');
    assert.equal(noRun.swarmId, 'claude-team:time-alfa');
    assert.ok(noRun.tokens);
    assert.equal(noRun.tokens.entradaTotal, 200);
    assert.equal(noRun.tokens.saidaTotal, 60);
    assert.equal(noRun.tokens.cacheLeituraTotal, 400);
    assert.equal(noRun.tokens.turnosTotal, 2);
    assert.equal(noRun.tokens.taxaCachePct, 67);
    assert.ok(noRun.subagentes);
    assert.equal(noRun.subagentes.length, 2);
    assert.equal(noRun.subagentes[0].nome, 'Explore');
    assert.equal(noRun.subagentes[0].estado, 'RUNNING');
    assert.equal(noRun.subagentes[0].modelo, 'Claude Sonnet');
    assert.equal(noRun.subagentes[0].atividadeAtual, 'Executando Grep');
    assert.equal(noRun.subagentes[1].estado, 'IDLE');
    assert.equal(noRun.subagentes[1].modelo, 'Claude Haiku');

    const noIdle = claudeAlfa.find(n => n.id.includes('bbbb2222'));
    assert.ok(noIdle);
    assert.equal(noIdle.estado, 'IDLE');
    assert.equal(noIdle.modelo, 'Claude Sonnet');

    assert.equal(snapAlfa.swarms.length, 1);
    const swTeam = snapAlfa.swarms[0];
    assert.equal(swTeam.id, 'claude-team:time-alfa');
    assert.equal(swTeam.projetoSlug, 'proj-alfa');
    assert.equal(swTeam.situacao, 'ativo');
    assert.deepEqual(swTeam.grupos, [{ nome: 'Tasks', feito: 1, total: 2 }]);
    assert.equal(swTeam.workers.length, 2);
    assert.equal(swTeam.workers[0].id, 'dev-api');
    assert.equal(swTeam.workers[0].estado, 'working');
    assert.equal(swTeam.workers[0].foco, 'Implementando rota');
    assert.equal(swTeam.workers[1].id, 'revisor');
    assert.equal(swTeam.workers[1].estado, 'waiting');

    const snapBeta = (await (await fetch(`${srv.endereco}/api/estado?projeto=proj-beta`)).json()) as {
      swarms: unknown[];
      estado: { registro: { nos: Array<{ origemDescoberta?: string; nome: string; estado: string }> } };
    };
    const claudeBeta = snapBeta.estado.registro.nos.filter(n => n.origemDescoberta === 'claude-code');
    assert.equal(claudeBeta.length, 1);
    assert.ok(claudeBeta[0].nome.includes('beta-isolada'));
    assert.equal(claudeBeta[0].estado, 'RUNNING');
    assert.equal(snapBeta.swarms.length, 0);
  });

  it('instalar-claude.mjs e idempotente e preserva conteudo fora dos marcadores e chaves de .claude.json', () => {
    const fakeHome = mkdtempSync(join(tmpdir(), 'vitral-inst-home-'));
    try {
      const claudeDir = join(fakeHome, '.claude');
      mkdirSync(claudeDir, { recursive: true });
      writeFileSync(
        join(claudeDir, 'CLAUDE.md'),
        '# Regras Pessoais Topo\n\nTexto antes.\n\n<!-- VITRAL:START -->\nbloco antigo\n<!-- VITRAL:END -->\n\nTexto depois.\n',
        'utf8',
      );
      writeFileSync(
        join(fakeHome, '.claude.json'),
        JSON.stringify(
          {
            theme: 'dark',
            customFlag: true,
            mcpServers: {
              outroServidor: { command: 'npx', args: ['-y', 'outro-mcp'] },
            },
          },
          null,
          2,
        ),
        'utf8',
      );

      const script = join(RAIZ_REPO, 'scripts', 'instalar-claude.mjs');
      execFileSync('node', [script, '--home-dir', fakeHome, '--quiet']);

      const skillsEsperadas = ['vitral-attach', 'vitral-nucleos', 'vitral-orquestrador', 'vitral-time-entrega'];
      for (const s of skillsEsperadas) {
        assert.equal(existsSync(join(claudeDir, 'skills', s, 'SKILL.md')), true);
      }

      const md1 = readFileSync(join(claudeDir, 'CLAUDE.md'), 'utf8');
      assert.ok(md1.includes('# Regras Pessoais Topo'));
      assert.ok(md1.includes('Texto antes.'));
      assert.ok(md1.includes('Texto depois.'));
      assert.equal(md1.includes('bloco antigo'), false);
      assert.ok(md1.includes('Equivalência Antigravity ↔ Claude Code'));
      assert.equal(md1.split('<!-- VITRAL:START -->').length - 1, 1);
      assert.equal(md1.split('<!-- VITRAL:END -->').length - 1, 1);

      const json1 = JSON.parse(readFileSync(join(fakeHome, '.claude.json'), 'utf8')) as {
        theme: string;
        customFlag: boolean;
        mcpServers: Record<string, { command: string; args: string[] }>;
      };
      assert.equal(json1.theme, 'dark');
      assert.equal(json1.customFlag, true);
      assert.deepEqual(json1.mcpServers.outroServidor, { command: 'npx', args: ['-y', 'outro-mcp'] });
      assert.equal(json1.mcpServers.vitral.command, 'node');
      assert.equal(json1.mcpServers.vitral.args[0], join(RAIZ_REPO, 'packages', 'mcp', 'dist', 'src', 'index.js'));

      execFileSync('node', [script, '--home-dir', fakeHome, '--quiet']);
      const md2 = readFileSync(join(claudeDir, 'CLAUDE.md'), 'utf8');
      const json2 = readFileSync(join(fakeHome, '.claude.json'), 'utf8');
      assert.equal(md2, md1);
      assert.equal(json2, JSON.stringify(json1, null, 2) + '\n');
    } finally {
      rmSync(fakeHome, { recursive: true, force: true });
    }
  });
});
