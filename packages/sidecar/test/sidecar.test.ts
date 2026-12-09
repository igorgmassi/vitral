import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { anexarProjeto, despacharOrdem, pedirAprovacao, registrarNo } from '@vitral/core';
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
});
