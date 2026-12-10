import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { anexarProjeto, calibrarModeloNo, despacharOrdem, pedirAprovacao, registrarNo } from '@vitral/core';
import { iniciarServidorSidecar, type InstanciaSidecar } from '../src/index.js';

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
});
