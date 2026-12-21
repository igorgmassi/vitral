import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { anexarProjeto, calibrarModeloNo, despacharOrdem, pedirAprovacao, registrarNo, vincularFontesExternas } from '@vitral/core';
import type { IncomingMessage } from 'node:http';
import type { NetworkInterfaceInfo } from 'node:os';
import {
  detectarIpTailscale,
  ehIpTailscale,
  ehOrigemTailscale,
  ehRequisicaoRemota,
  iniciarServidorSidecar,
  obterOuCriarTokenDispositivo,
  type InstanciaSidecar,
} from '../src/index.js';

describe('@vitral/sidecar', () => {
  let homeTemp = '';
  let repoTemp = '';
  let brainTemp = '';
  let srv: InstanciaSidecar | null = null;
  const prevHome = process.env.VITRAL_HOME;
  const prevToken = process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;

  beforeEach(() => {
    homeTemp = mkdtempSync(join(tmpdir(), 'vitral-sc-home-'));
    repoTemp = mkdtempSync(join(tmpdir(), 'vitral-sc-repo-'));
    brainTemp = mkdtempSync(join(tmpdir(), 'vitral-sc-brain-'));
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
  });

  it('serve estado, SSE, descobre Swarm nativo sanitizado e exige token de sidecar quando configurado', async () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Sidecar Demo' });
    despacharOrdem('sidecar-demo', { titulo: 'Criar modulo core', timeId: 'time-a', repositorios: ['sidecar-demo'] });
    pedirAprovacao('sidecar-demo', { de: 'time-a', tipo: 'MERGE', titulo: 'Aprovar PR #10' });

    const convId = 'abcd1234-5678-90ef-1111-222233334444';
    registrarNo('sidecar-demo', {
      id: 'time-a',
      nome: 'Time A',
      conversationId: convId,
    });

    const swarmDir = join(brainTemp, convId, '.system_generated', 'swarm');
    mkdirSync(swarmDir, { recursive: true });
    writeFileSync(
      join(swarmDir, 'members.json'),
      JSON.stringify({
        title: 'Enxame Checkout',
        members: {
          coordinator: { role: 'coordinator' },
          desenvolvedor: { role: 'worker', wake_mode: 'working', model: 'Neon Medium', workspace_mode: 'share' },
          revisor: { role: 'worker', wake_mode: 'waiting', model: 'Neon High', workspace_mode: 'inherit' },
        },
      }),
      'utf8',
    );
    writeFileSync(
      join(swarmDir, 'plan.json'),
      JSON.stringify({
        goal: { title: 'Checkout', summary: 'Entregar endpoint seguro' },
        groups: [{ title: 'API', items: [{ done: true }, { done: false }] }],
      }),
      'utf8',
    );
    writeFileSync(
      join(swarmDir, 'board.jsonl'),
      `${JSON.stringify({ sender: 'desenvolvedor', to: '@revisor', body: 'Testar token=segredo123 pronto' })}\n`,
      'utf8',
    );

    process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN = 'segredo-ui-teste';
    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp] });

    const healthResp = await fetch(`${srv.endereco}/health`);
    assert.equal(healthResp.status, 200);
    const healthJson = (await healthResp.json()) as { ok: boolean };
    assert.equal(healthJson.ok, true);

    const estadoResp = await fetch(`${srv.endereco}/api/estado`);
    assert.equal(estadoResp.status, 200);
    const estadoJson = (await estadoResp.json()) as {
      projetoAtivo: string;
      swarms: Array<{ timeIdVinculado: string | null; workers: Array<{ id: string }>; quadro: Array<{ texto: string }> }>;
    };
    assert.equal(estadoJson.projetoAtivo, 'sidecar-demo');
    assert.equal(estadoJson.swarms.length, 1);
    assert.equal(estadoJson.swarms[0].timeIdVinculado, 'time-a');
    assert.equal(estadoJson.swarms[0].workers.length, 2);
    assert.equal(estadoJson.swarms[0].quadro[0].texto.includes('segredo123'), false);

    const sseCtrl = new AbortController();
    const sseResp = await fetch(`${srv.endereco}/eventos`, { signal: sseCtrl.signal });
    assert.equal(sseResp.status, 200);
    const reader = sseResp.body!.getReader();
    const firstChunk = await reader.read();
    const textChunk = new TextDecoder().decode(firstChunk.value);
    assert.match(textChunk, /^data: /);
    sseCtrl.abort();

    const unauthResp = await fetch(`${srv.endereco}/api/aprovacoes/responder`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projeto: 'sidecar-demo', aprId: 'APR-0001', decisao: 'aprovada' }),
    });
    assert.equal(unauthResp.status, 401);

    const authResp = await fetch(`${srv.endereco}/api/aprovacoes/responder`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-sidecar-token': 'segredo-ui-teste',
      },
      body: JSON.stringify({ projeto: 'sidecar-demo', aprId: 'APR-0001', decisao: 'aprovada', nota: 'Ok' }),
    });
    assert.equal(authResp.status, 200);

    const refResp = await fetch(`${srv.endereco}/api/mural`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        referer: `${srv.endereco}/?token=segredo-ui-teste`,
      },
      body: JSON.stringify({ projeto: 'sidecar-demo', assunto: 'Teste referer' }),
    });
    assert.equal(refResp.status, 200);
  });

  it('respeita ANTIGRAVITY_SIDECAR_WEB_PORT quando definida', async () => {
    const prevWebPort = process.env.ANTIGRAVITY_SIDECAR_WEB_PORT;
    process.env.ANTIGRAVITY_SIDECAR_WEB_PORT = '5298';
    try {
      srv = await iniciarServidorSidecar({ brainDirs: [brainTemp] });
      assert.equal(srv.porta, 5298);
    } finally {
      if (prevWebPort === undefined) delete process.env.ANTIGRAVITY_SIDECAR_WEB_PORT;
      else process.env.ANTIGRAVITY_SIDECAR_WEB_PORT = prevWebPort;
    }
  });

  it('permite CORS apenas para origens locais e bloqueia mutacoes cross-origin externas', async () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Cors Demo' });
    delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp] });

    const localGet = await fetch(`${srv.endereco}/health`, {
      headers: { origin: 'http://127.0.0.1:5173' },
    });
    assert.equal(localGet.status, 200);
    assert.equal(localGet.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');

    const localOptions = await fetch(`${srv.endereco}/api/estado`, {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:5173' },
    });
    assert.equal(localOptions.status, 204);
    assert.equal(localOptions.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    const extGet = await fetch(`${srv.endereco}/health`, {
      headers: { origin: 'https://site-externo.exemplo' },
    });
    assert.equal(extGet.status, 200);
    assert.equal(extGet.headers.get('access-control-allow-origin'), null);

    const extOptions = await fetch(`${srv.endereco}/api/estado`, {
      method: 'OPTIONS',
      headers: { origin: 'https://site-externo.exemplo' },
    });
    assert.equal(extOptions.status, 403);

    const extPost = await fetch(`${srv.endereco}/api/mural`, {
      method: 'POST',
      headers: {
        origin: 'https://site-externo.exemplo',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ projeto: 'cors-demo', assunto: 'Tentativa externa' }),
    });
    assert.equal(extPost.status, 403);
  });

  it('preserva modelo configurado vs modeloDetectado e aceita POST /api/nos/esforco-lote', async () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Esforco Sc Demo' });
    const convId = 'bbbb1234-5678-90ef-1111-222233334444';
    registrarNo('esforco-sc-demo', {
      id: 'time-a',
      nome: 'Time A',
      conversationId: convId,
      modelo: 'Carbon High',
    });
    calibrarModeloNo('esforco-sc-demo', 'time-a', 'Carbon High');

    const logDir = join(brainTemp, convId, '.system_generated', 'logs');
    mkdirSync(logDir, { recursive: true });
    writeFileSync(
      join(logDir, 'transcript.jsonl'),
      `${JSON.stringify({
        type: 'PLANNER_RESPONSE',
        created_at: new Date().toISOString(),
        model: 'gemini-4-hydrogen-low',
        content: 'Executando entrega',
        input_tokens: 100,
        output_tokens: 20,
      })}\n`,
      'utf8',
    );

    delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp] });

    const st1 = (await (await fetch(`${srv.endereco}/api/estado?projeto=esforco-sc-demo`)).json()) as {
      estado: {
        registro: {
          nos: Array<{
            id: string;
            modelo: string;
            modeloDetectado?: string;
            esforco?: string;
            divergenciaModelo?: boolean;
          }>;
        };
      };
    };
    const no1 = st1.estado.registro.nos.find(n => n.id === 'time-a');
    assert.ok(no1);
    assert.equal(no1.modelo, 'Carbon High');
    assert.equal(no1.modeloDetectado, 'Hydrogen Low');
    assert.equal(no1.esforco, 'high');
    assert.equal(no1.divergenciaModelo, true);

    const loteResp = await fetch(`${srv.endereco}/api/nos/esforco-lote`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        projeto: 'esforco-sc-demo',
        perfilId: 'economico',
        alteracoesNos: [{ noId: 'time-a', modelo: 'Hydrogen Low' }],
        esforcoWorkers: { planejador: 'Carbon Medium' },
        publicarNoMural: true,
      }),
    });
    assert.equal(loteResp.status, 200);

    const st2 = (await (await fetch(`${srv.endereco}/api/estado?projeto=esforco-sc-demo`)).json()) as {
      estado: {
        registro: {
          nos: Array<{ id: string; modelo: string; divergenciaModelo?: boolean }>;
        };
        preferencias?: { perfilEsforcoAtivo?: string; esforcoWorkers?: Record<string, string> };
      };
    };
    const no2 = st2.estado.registro.nos.find(n => n.id === 'time-a');
    assert.equal(no2?.modelo, 'Hydrogen Low');
    assert.equal(Boolean(no2?.divergenciaModelo), false);
    assert.equal(st2.estado.preferencias?.perfilEsforcoAtivo, 'economico');
    assert.equal(st2.estado.preferencias?.esforcoWorkers?.planejador, 'Carbon Medium');
  });

  it('retorna projetosVivos com todos os projetos anexados em GET /api/estado', async () => {
    const repoAlfa = join(repoTemp, 'alfa');
    const repoBeta = join(repoTemp, 'beta');
    mkdirSync(repoAlfa, { recursive: true });
    mkdirSync(repoBeta, { recursive: true });
    anexarProjeto({ caminhoRaiz: repoAlfa, nome: 'Projeto Alfa', slug: 'alfa-multi', modo: 'externo' });
    anexarProjeto({ caminhoRaiz: repoBeta, nome: 'Projeto Beta', slug: 'beta-multi', modo: 'externo' });
    delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp] });

    const snap = (await (await fetch(`${srv.endereco}/api/estado`)).json()) as {
      projetoAtivo: string;
      projetosVivos?: Array<{
        slug: string;
        nome: string;
        nos: Array<{ id: string; estado: string }>;
        runningCount: number;
        ordensAtivas: number;
        pendentesApr: number;
      }>;
    };

    assert.ok(Array.isArray(snap.projetosVivos));
    const alfa = snap.projetosVivos!.find(p => p.slug === 'alfa-multi');
    const beta = snap.projetosVivos!.find(p => p.slug === 'beta-multi');
    assert.ok(alfa);
    assert.ok(beta);
    assert.equal(alfa.nome, 'Projeto Alfa');
    assert.equal(beta.nome, 'Projeto Beta');
    assert.ok(alfa.nos.length >= 2);
    assert.ok(beta.nos.length >= 2);
  });

  it('isola Swarms por projeto e conversationId sem vazar atividade para outro projeto com mesmos ids', async () => {
    const repoA = join(repoTemp, 'proj-a');
    const repoB = join(repoTemp, 'proj-b');
    mkdirSync(repoA, { recursive: true });
    mkdirSync(repoB, { recursive: true });
    anexarProjeto({ caminhoRaiz: repoA, nome: 'Projeto A', slug: 'proj-a', modo: 'externo' });
    anexarProjeto({ caminhoRaiz: repoB, nome: 'Projeto B', slug: 'proj-b', modo: 'externo' });

    const convA = 'aaaa1111-2222-3333-4444-555566667777';
    const convB = 'bbbb1111-2222-3333-4444-555566667777';
    registrarNo('proj-a', { id: 'time-a', nome: 'Time A', conversationId: convA });
    registrarNo('proj-b', { id: 'time-a', nome: 'Time A', conversationId: convB });

    const swarmDirB = join(brainTemp, convB, '.system_generated', 'swarm');
    mkdirSync(swarmDirB, { recursive: true });
    writeFileSync(
      join(swarmDirB, 'members.json'),
      JSON.stringify({
        title: 'Swarm Exclusivo B',
        members: {
          coordinator: { role: 'coordinator' },
          'dev-back': { role: 'worker', wake_mode: 'working', model: 'Neon Medium', workspace_mode: 'share' },
        },
      }),
      'utf8',
    );

    delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp] });

    const snapA = (await (await fetch(`${srv.endereco}/api/estado?projeto=proj-a`)).json()) as {
      projetoAtivo: string;
      swarms: Array<{ id: string; projetoSlug?: string | null }>;
      swarmsTodos?: Array<{ id: string; projetoSlug?: string | null }>;
      estado: { registro: { nos: Array<{ id: string; estado: string; atividadeAtual?: string }> } };
      projetosVivos?: Array<{ slug: string; runningCount: number }>;
    };

    assert.equal(snapA.projetoAtivo, 'proj-a');
    assert.equal(snapA.swarms.length, 0);
    assert.equal(snapA.swarmsTodos?.length, 1);
    assert.equal(snapA.swarmsTodos?.[0].projetoSlug, 'proj-b');

    const timeA = snapA.estado.registro.nos.find(n => n.id === 'time-a');
    assert.ok(timeA);
    assert.equal(timeA.estado, 'IDLE');
    assert.equal(timeA.atividadeAtual?.includes('dev-back'), false);

    const vivoA = snapA.projetosVivos?.find(p => p.slug === 'proj-a');
    const vivoB = snapA.projetosVivos?.find(p => p.slug === 'proj-b');
    assert.equal(vivoA?.runningCount, 0);
    assert.equal(vivoB?.runningCount, 1);
  });

  it('descobre conversas temporarias do sqlite com isolamento, filtros e sem vazar arquivadas/subagentes', async () => {
    const repoA = join(repoTemp, 'tmp-a');
    const repoB = join(repoTemp, 'tmp-b');
    mkdirSync(repoA, { recursive: true });
    mkdirSync(repoB, { recursive: true });
    anexarProjeto({ caminhoRaiz: repoA, nome: 'Alpha Temp', slug: 'alpha-temp', modo: 'externo' });
    anexarProjeto({ caminhoRaiz: repoB, nome: 'Beta Temp', slug: 'beta-temp', modo: 'externo' });

    const convFixoA = '1111aaaa-0000-0000-0000-000000000001';
    const convFixoB = '2222bbbb-0000-0000-0000-000000000001';
    registrarNo('alpha-temp', { id: 'time-a', nome: 'Time A', conversationId: convFixoA });
    registrarNo('beta-temp', { id: 'time-a', nome: 'Time A', conversationId: convFixoB });

    const dbPath = join(brainTemp, 'conversation_summaries.db');
    const db = new DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT,
        preview TEXT,
        last_modified_time TEXT,
        workspace_uris TEXT,
        status TEXT,
        project_id TEXT,
        parent_conversation_id TEXT,
        killed INTEGER
      );
      CREATE TABLE conversations_fts (
        conversation_id TEXT,
        archived INTEGER
      );
    `);

    const agora = Date.now();
    const iso = (deltaHoras: number) => new Date(agora - deltaHoras * 3_600_000).toISOString();

    const ins = db.prepare(`
      INSERT INTO conversation_summaries
      (conversation_id, title, preview, last_modified_time, workspace_uris, status, project_id, parent_conversation_id, killed)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insFts = db.prepare(`INSERT INTO conversations_fts (conversation_id, archived) VALUES (?, ?)`);

    ins.run(convFixoA, 'Time A Alpha', '', iso(1), '', 'CASCADE_RUN_STATUS_IDLE', 'pid-alpha', null, 0);
    ins.run(convFixoB, 'Time A Beta', '', iso(1), '', 'CASCADE_RUN_STATUS_IDLE', 'pid-beta', null, 0);

    ins.run('temp1111-0000-0000-0000-000000000002', 'QA API #101 (temp-qa-101)', 'Rodando validações', iso(0.1), '', 'CASCADE_RUN_STATUS_RUNNING', 'pid-alpha', null, 0);
    ins.run('temp2222-0000-0000-0000-000000000003', 'Monitor PRs (temp-monitor)', 'Verificando merges', iso(40), '', 'CASCADE_RUN_STATUS_IDLE', 'pid-alpha', null, 0);
    ins.run('temp3333-0000-0000-0000-000000000004', 'Análise rápida recente', 'Investigação pontual', iso(2), '', 'CASCADE_RUN_STATUS_IDLE', 'pid-alpha', null, 0);

    ins.run('temp4444-0000-0000-0000-000000000005', 'Conversa antiga comum', '', iso(48), '', 'CASCADE_RUN_STATUS_IDLE', 'pid-alpha', null, 0);
    ins.run('temp5555-0000-0000-0000-000000000006', 'Subagente interno', '', iso(0.1), '', 'CASCADE_RUN_STATUS_RUNNING', 'pid-alpha', convFixoA, 0);
    ins.run('temp6666-0000-0000-0000-000000000007', 'Encerrada killed', '', iso(0.1), '', 'CASCADE_RUN_STATUS_IDLE', 'pid-alpha', null, 1);
    ins.run('temp7777-0000-0000-0000-000000000008', 'Arquivada (temp-arch)', '', iso(0.5), '', 'CASCADE_RUN_STATUS_IDLE', 'pid-alpha', null, 0);
    insFts.run('temp7777-0000-0000-0000-000000000008', 1);

    ins.run('temp8888-0000-0000-0000-000000000009', 'Hotfix Beta (temp-beta)', '', iso(0.2), '', 'CASCADE_RUN_STATUS_RUNNING', 'pid-beta', null, 0);
    db.close();

    delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    srv = await iniciarServidorSidecar({
      porta: 0,
      brainDirs: [brainTemp],
      conversationsDbPath: dbPath,
    });

    const snapAlpha = (await (await fetch(`${srv.endereco}/api/estado?projeto=alpha-temp`)).json()) as {
      estado: {
        registro: {
          nos: Array<{
            id: string;
            tipo: string;
            temporario?: boolean;
            origemDescoberta?: string;
            estado: string;
            conversationId: string;
          }>;
        };
      };
      projetosVivos: Array<{ slug: string; runningCount: number; nos: Array<{ id: string; tipo: string }> }>;
    };

    const tempsAlpha = snapAlpha.estado.registro.nos.filter(n => n.tipo === 'temporario');
    assert.equal(tempsAlpha.length, 3);
    assert.equal(tempsAlpha[0].id, 'temp-qa-101');
    assert.equal(tempsAlpha[0].estado, 'RUNNING');
    assert.equal(tempsAlpha[0].temporario, true);
    assert.equal(tempsAlpha[0].origemDescoberta, 'antigravity');
    assert.ok(tempsAlpha.some(n => n.id === 'temp-monitor' && n.estado === 'IDLE'));
    assert.ok(tempsAlpha.some(n => n.conversationId === 'temp3333-0000-0000-0000-000000000004'));
    assert.equal(
      tempsAlpha.some(n =>
        ['temp4444', 'temp5555', 'temp6666', 'temp7777', 'temp8888'].some(p => n.conversationId.startsWith(p)),
      ),
      false,
    );

    const vivoBeta = snapAlpha.projetosVivos.find(p => p.slug === 'beta-temp');
    assert.ok(vivoBeta);
    assert.equal(vivoBeta.nos.filter(n => n.tipo === 'temporario').length, 1);
    assert.equal(vivoBeta.runningCount, 1);
  });

  it('descobre subagentes ao vivo acoplados ao no pai sem vazar para temporarias', async () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Sub Demo', slug: 'sub-demo', modo: 'externo' });
    const convPai = '3333cccc-0000-0000-0000-000000000001';
    registrarNo('sub-demo', { id: 'orquestrador', tipo: 'orquestrador', nome: 'Orq Sub', conversationId: convPai });

    const subRunId = '4444dddd-0000-0000-0000-000000000002';
    const subIdleRecenteId = '5555eeee-0000-0000-0000-000000000003';
    const subIdleAntigoId = '6666ffff-0000-0000-0000-000000000004';
    const subKilledId = '7777aaaa-0000-0000-0000-000000000005';
    const subArquivadoId = '8888bbbb-0000-0000-0000-000000000006';

    const dbPath = join(brainTemp, 'conversation_summaries.db');
    const db = new DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT,
        preview TEXT,
        last_modified_time TEXT,
        workspace_uris TEXT,
        status TEXT,
        project_id TEXT,
        agent_name TEXT,
        parent_conversation_id TEXT,
        nesting_depth INTEGER,
        not_fully_idle INTEGER,
        killed INTEGER
      );
      CREATE TABLE conversations_fts (
        conversation_id TEXT,
        archived INTEGER
      );
    `);

    const agora = Date.now();
    const iso = (deltaHoras: number) => new Date(agora - deltaHoras * 3_600_000).toISOString();

    const ins = db.prepare(`
      INSERT INTO conversation_summaries
      (conversation_id, title, preview, last_modified_time, workspace_uris, status, project_id, agent_name, parent_conversation_id, nesting_depth, not_fully_idle, killed)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insFts = db.prepare(`INSERT INTO conversations_fts (conversation_id, archived) VALUES (?, ?)`);

    ins.run(convPai, 'Orq Pai', '', iso(0.1), '', 'CASCADE_RUN_STATUS_IDLE', 'pid-sub', '', null, 0, 0, 0);
    ins.run(subRunId, '', '', iso(0.05), '', 'CASCADE_RUN_STATUS_RUNNING', 'pid-sub', 'self', convPai, 1, 1, 0);
    ins.run(subIdleRecenteId, '', '', iso(0.5), '', 'CASCADE_RUN_STATUS_IDLE', 'pid-sub', 'research', convPai, 1, 0, 0);
    ins.run(subIdleAntigoId, '', '', iso(5), '', 'CASCADE_RUN_STATUS_IDLE', 'pid-sub', 'self', convPai, 1, 0, 0);
    ins.run(subKilledId, '', '', iso(0.1), '', 'CASCADE_RUN_STATUS_RUNNING', 'pid-sub', 'self', convPai, 1, 0, 1);
    ins.run(subArquivadoId, '', '', iso(0.1), '', 'CASCADE_RUN_STATUS_RUNNING', 'pid-sub', 'self', convPai, 1, 0, 0);
    insFts.run(subArquivadoId, 1);
    db.close();

    const logPaiDir = join(brainTemp, convPai, '.system_generated', 'logs');
    mkdirSync(logPaiDir, { recursive: true });
    writeFileSync(
      join(logPaiDir, 'transcript.jsonl'),
      [
        JSON.stringify({
          type: 'PLANNER_RESPONSE',
          tool_calls: [
            {
              name: 'invoke_subagent',
              args: {
                Role: JSON.stringify('Engenharia Sub Teste'),
                Model: JSON.stringify('pro'),
                Prompt: JSON.stringify('prompt-sigiloso-nao-pode-vazar'),
                TypeName: JSON.stringify('self'),
              },
            },
          ],
        }),
        JSON.stringify({
          type: 'GENERIC',
          content: `Subagent launched: {"conversationId": "${subRunId}"}`,
        }),
        JSON.stringify({
          type: 'PLANNER_RESPONSE',
          tool_calls: [
            {
              name: 'invoke_subagent',
              args: {
                Role: JSON.stringify('Pesquisador Teste'),
                Model: JSON.stringify('flash'),
                Prompt: JSON.stringify('outro-prompt-sigiloso'),
                TypeName: JSON.stringify('research'),
              },
            },
          ],
        }),
        JSON.stringify({
          type: 'GENERIC',
          content: `Subagent launched: {"conversationId": "${subIdleRecenteId}"}`,
        }),
      ].join('\n'),
      'utf8',
    );

    const logSubDir = join(brainTemp, subRunId, '.system_generated', 'logs');
    mkdirSync(logSubDir, { recursive: true });
    writeFileSync(
      join(logSubDir, 'transcript.jsonl'),
      `${JSON.stringify({
        type: 'PLANNER_RESPONSE',
        created_at: new Date(agora - 60_000).toISOString(),
        model: 'gemini-4-carbon-high',
        tool_calls: [{ name: 'update_focus', arguments: { focus: 'Analisando diff seguro' } }],
      })}\n`,
      'utf8',
    );

    delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    srv = await iniciarServidorSidecar({
      porta: 0,
      brainDirs: [brainTemp],
      conversationsDbPath: dbPath,
    });

    const resp = await fetch(`${srv.endereco}/api/estado?projeto=sub-demo`);
    assert.equal(resp.status, 200);
    const raw = await resp.text();
    assert.equal(raw.includes('prompt-sigiloso-nao-pode-vazar'), false);
    assert.equal(raw.includes('outro-prompt-sigiloso'), false);

    const snap = JSON.parse(raw) as {
      estado: {
        registro: {
          nos: Array<{
            id: string;
            tipo: string;
            subagentes?: Array<{
              conversationId: string;
              parentConversationId: string;
              nome: string;
              tipoAgente: string;
              estado: string;
              modelo?: string;
              atividadeAtual?: string;
              nestingDepth?: number;
            }>;
          }>;
        };
      };
    };

    const temps = snap.estado.registro.nos.filter(n => n.tipo === 'temporario');
    assert.equal(temps.length, 0);

    const orq = snap.estado.registro.nos.find(n => n.id === 'orquestrador');
    assert.ok(orq);
    assert.ok(Array.isArray(orq.subagentes));
    assert.equal(orq.subagentes.length, 2);

    const primeiro = orq.subagentes[0];
    assert.equal(primeiro.conversationId, subRunId);
    assert.equal(primeiro.parentConversationId, convPai);
    assert.equal(primeiro.nome, 'Engenharia Sub Teste');
    assert.equal(primeiro.tipoAgente, 'self');
    assert.equal(primeiro.estado, 'RUNNING');
    assert.equal(primeiro.modelo, 'Carbon High');
    assert.equal(primeiro.atividadeAtual, 'Analisando diff seguro');
    assert.equal(primeiro.nestingDepth, 1);

    const segundo = orq.subagentes[1];
    assert.equal(segundo.conversationId, subIdleRecenteId);
    assert.equal(segundo.nome, 'Pesquisador Teste');
    assert.equal(segundo.tipoAgente, 'research');
    assert.equal(segundo.estado, 'IDLE');
    assert.equal(segundo.modelo, 'flash');

    assert.equal(
      orq.subagentes.some(s => [subIdleAntigoId, subKilledId, subArquivadoId].includes(s.conversationId)),
      false,
    );
  });

  it('expoe rotas de memoria FTS5/Context Pack e protege mutacoes remotas via Tailscale com token de dispositivo', async () => {
    const docsDir = join(repoTemp, 'docs-remoto');
    mkdirSync(docsDir, { recursive: true });
    writeFileSync(
      join(docsDir, 'Contrato-Gateway.md'),
      '---\ntags: [gateway, contrato]\n---\n# Contrato Gateway\n\nAutenticacao com token rotativo.\n',
      'utf8',
    );
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Remoto Demo', slug: 'remoto-demo', modo: 'externo' });
    vincularFontesExternas('remoto-demo', { pastasDocumentos: [docsDir] });
    const ord = despacharOrdem('remoto-demo', { titulo: 'Ajustar gateway remoto', timeId: 'time-a' });

    const authPath = join(homeTemp, 'auth.json');
    const pushPath = join(homeTemp, 'notificacoes.json');
    const tokenDisp = obterOuCriarTokenDispositivo(authPath).tokenDispositivo;
    delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp], authPath, notificacoesPath: pushPath });

    const respReindex = await fetch(`${srv.endereco}/api/memoria/reindexar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projeto: 'remoto-demo' }),
    });
    assert.equal(respReindex.status, 200);
    const bodyReindex = (await respReindex.json()) as { ok: boolean; resumo: { totalDocumentos: number } };
    assert.equal(bodyReindex.ok, true);
    assert.equal(bodyReindex.resumo.totalDocumentos, 1);

    const respBusca = await fetch(
      `${srv.endereco}/api/memoria/buscar?projeto=remoto-demo&q=${encodeURIComponent('token rotativo')}`,
    );
    assert.equal(respBusca.status, 200);
    const bodyBusca = (await respBusca.json()) as { resultados: Array<{ titulo: string }> };
    assert.equal(bodyBusca.resultados.length, 1);

    const respPack = await fetch(`${srv.endereco}/api/memoria/context-pack?projeto=remoto-demo&ordem=${ord.id}`);
    assert.equal(respPack.status, 200);
    const bodyPack = (await respPack.json()) as { ordemId: string; resumoTexto: string };
    assert.equal(bodyPack.ordemId, ord.id);
    assert.ok(bodyPack.resumoTexto.includes('Contrato Gateway'));

    const origemTailscale = 'https://mac-mini.tailnet.ts.net';
    const respBloqueada = await fetch(`${srv.endereco}/api/mural`, {
      method: 'POST',
      headers: { origin: origemTailscale, 'content-type': 'application/json' },
      body: JSON.stringify({ projeto: 'remoto-demo', assunto: 'Sem token deve falhar' }),
    });
    assert.equal(respBloqueada.status, 401);

    const respAutorizada = await fetch(`${srv.endereco}/api/mural`, {
      method: 'POST',
      headers: {
        origin: origemTailscale,
        'content-type': 'application/json',
        'x-vitral-device-token': tokenDisp,
      },
      body: JSON.stringify({ projeto: 'remoto-demo', assunto: 'Autorizada via Tailscale' }),
    });
    assert.equal(respAutorizada.status, 200);

    const respPush = await fetch(`${srv.endereco}/api/push/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        habilitado: true,
        webhookNtfyUrl: 'https://ntfy.exemplo.local/vitral-teste',
        telegramBotToken: '123456:secreto-tg',
        telegramChatId: '99999',
      }),
    });
    assert.equal(respPush.status, 200);
    const bodyPush = (await respPush.json()) as {
      config: { ntfyConfigurado: boolean; telegramConfigurado: boolean; vapidPublicKey: string };
    };
    assert.equal(bodyPush.config.ntfyConfigurado, true);
    assert.equal(bodyPush.config.telegramConfigurado, true);
    assert.ok(bodyPush.config.vapidPublicKey.length > 20);
    assert.equal(JSON.stringify(bodyPush).includes('secreto-tg'), false);

    const respFin = await fetch(`${srv.endereco}/api/finops?projeto=remoto-demo`);
    assert.equal(respFin.status, 200);
    const bodyFin = (await respFin.json()) as { projeto: string; spansOtel: unknown[] };
    assert.equal(bodyFin.projeto, 'remoto-demo');
    assert.ok(bodyFin.spansOtel.length >= 1);

    const respOtel = await fetch(`${srv.endereco}/api/finops/otel?projeto=remoto-demo`);
    assert.equal(respOtel.status, 200);

    const respReplay = await fetch(`${srv.endereco}/api/replay?projeto=remoto-demo`);
    assert.equal(respReplay.status, 200);
    const bodyReplay = (await respReplay.json()) as { eventos: Array<{ alvo: string }> };
    assert.ok(bodyReplay.eventos.some(e => e.alvo === ord.id));

    const respTmuxLocal = await fetch(`${srv.endereco}/api/terminal/sessoes`);
    assert.equal(respTmuxLocal.status, 200);

    const respTmuxSemToken = await fetch(`${srv.endereco}/api/terminal/sessoes`, {
      headers: { origin: origemTailscale },
    });
    assert.equal(respTmuxSemToken.status, 401);

    const respTmuxComToken = await fetch(`${srv.endereco}/api/terminal/sessoes`, {
      headers: { origin: origemTailscale, 'x-vitral-device-token': tokenDisp },
    });
    assert.equal(respTmuxComToken.status, 200);

    const respTmuxInvalido = await fetch(`${srv.endereco}/api/terminal/capturar?sessao=../ruim`);
    assert.equal(respTmuxInvalido.status, 400);
  });

  it('filtra faixa CGNAT 100.64.0.0/10 do Tailscale e protege mutacoes vindas de IP Tailscale', async () => {
    assert.equal(ehIpTailscale('100.64.0.1'), true);
    assert.equal(ehIpTailscale('100.110.8.83'), true);
    assert.equal(ehIpTailscale('100.127.255.254'), true);
    assert.equal(ehIpTailscale('::ffff:100.100.10.20'), true);
    assert.equal(ehIpTailscale('100.63.255.255'), false);
    assert.equal(ehIpTailscale('100.128.0.1'), false);
    assert.equal(ehIpTailscale('192.168.18.155'), false);
    assert.equal(ehIpTailscale('127.0.0.1'), false);
    assert.equal(ehIpTailscale('100.064.0.1'), false);

    const ipDetectado = detectarIpTailscale({
      lo0: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' }],
      en0: [{ address: '192.168.18.155', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '192.168.18.155/24' }],
      utun4: [
        { address: 'fd7a:115c:a1e0::1', netmask: 'ffff::', family: 'IPv6', mac: '00:00:00:00:00:00', internal: false, cidr: 'fd7a:115c:a1e0::1/128', scopeid: 0 },
        { address: '100.110.8.83', netmask: '255.255.255.255', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '100.110.8.83/32' },
      ],
    } as NodeJS.Dict<NetworkInterfaceInfo[]>);
    assert.equal(ipDetectado, '100.110.8.83');

    const ipAusente = detectarIpTailscale({
      en0: [{ address: '10.0.0.5', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '10.0.0.5/24' }],
    } as NodeJS.Dict<NetworkInterfaceInfo[]>);
    assert.equal(ipAusente, null);

    assert.equal(ehOrigemTailscale('http://100.110.8.83:5200', 5200), true);
    assert.equal(ehOrigemTailscale('http://100.110.8.83:9999', 5200), false);
    assert.equal(ehOrigemTailscale('http://192.168.18.155:5200', 5200), false);
    assert.equal(ehOrigemTailscale('https://mac-mini.tailnet.ts.net', 5200), true);

    assert.equal(
      ehRequisicaoRemota({
        headers: { host: '100.110.8.83:5200' },
        socket: { remoteAddress: '100.64.5.9', localAddress: '100.110.8.83' },
      } as unknown as IncomingMessage),
      true,
    );
    assert.equal(
      ehRequisicaoRemota({
        headers: { host: '127.0.0.1:5200' },
        socket: { remoteAddress: '100.64.5.9', localAddress: '127.0.0.1' },
      } as unknown as IncomingMessage),
      true,
    );
    assert.equal(
      ehRequisicaoRemota({
        headers: { host: '127.0.0.1:5200' },
        socket: { remoteAddress: '127.0.0.1', localAddress: '127.0.0.1' },
      } as unknown as IncomingMessage),
      false,
    );

    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Tailscale Direto Demo', slug: 'ts-direto-demo', modo: 'externo' });
    const authPath = join(homeTemp, 'auth-ts.json');
    const tokenDisp = obterOuCriarTokenDispositivo(authPath).tokenDispositivo;
    delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp], authPath, bindTailscale: false });

    const srvLocal = srv;
    const origemDiretaOk = `http://100.110.8.83:${srvLocal.porta}`;
    const origemDiretaOutraPorta = `http://100.110.8.83:${srvLocal.porta + 1}`;

    const corsOk = await fetch(`${srvLocal.endereco}/health`, {
      headers: { origin: origemDiretaOk },
    });
    assert.equal(corsOk.status, 200);
    assert.equal(corsOk.headers.get('access-control-allow-origin'), origemDiretaOk);

    const corsPortaErrada = await fetch(`${srvLocal.endereco}/api/estado`, {
      method: 'OPTIONS',
      headers: { origin: origemDiretaOutraPorta },
    });
    assert.equal(corsPortaErrada.status, 403);

    const leituraDireta = await fetch(`${srvLocal.endereco}/api/estado?projeto=ts-direto-demo`, {
      headers: { origin: origemDiretaOk },
    });
    assert.equal(leituraDireta.status, 200);

    for (const metodo of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const respBloq = await fetch(`${srvLocal.endereco}/api/obsidian/sincronizar`, {
        method: metodo,
        headers: { origin: origemDiretaOk, 'content-type': 'application/json' },
        body: JSON.stringify({ projeto: 'ts-direto-demo' }),
      });
      assert.equal(respBloq.status, 401);
    }

    const respAutorizadaCgnat = await fetch(`${srvLocal.endereco}/api/mural`, {
      method: 'POST',
      headers: {
        origin: origemDiretaOk,
        'content-type': 'application/json',
        'x-vitral-device-token': tokenDisp,
      },
      body: JSON.stringify({ projeto: 'ts-direto-demo', assunto: 'Mutacao autorizada CGNAT' }),
    });
    assert.equal(respAutorizadaCgnat.status, 200);

    const ipHost = detectarIpTailscale();
    if (ipHost) {
      await srvLocal.fechar();
      const srvTs = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp], authPath, bindTailscale: true });
      srv = srvTs;
      const urlEsperada = `http://${ipHost}:${srvTs.porta}`;
      assert.equal(srvTs.urlTailscaleDireta, urlEsperada);

      const healthTs = (await (await fetch(`${urlEsperada}/health`)).json()) as {
        ok: boolean;
        urlTailscaleDireta?: string;
      };
      assert.equal(healthTs.ok, true);
      assert.equal(healthTs.urlTailscaleDireta, urlEsperada);

      const authStatusTs = (await (await fetch(`${urlEsperada}/api/auth/status`)).json()) as {
        remoto: boolean;
        autenticado: boolean;
        urlTailscaleDireta?: string;
      };
      assert.equal(authStatusTs.remoto, true);
      assert.equal(authStatusTs.autenticado, false);
      assert.equal(authStatusTs.urlTailscaleDireta, urlEsperada);

      const postSemTokenTs = await fetch(`${urlEsperada}/api/obsidian/sincronizar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ projeto: 'ts-direto-demo' }),
      });
      assert.equal(postSemTokenTs.status, 401);
    }
  });
});
