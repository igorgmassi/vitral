import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  anexarProjeto,
  carregarEstadoProjeto,
  vincularFontesExternas,
} from '@vitral/core';
import {
  iniciarServidorSidecar,
  obterOuCriarTokenDispositivo,
  type InstanciaSidecar,
} from '../src/index.js';

describe('Central de Comando Mobile', () => {
  let homeTemp = '';
  let repoTemp = '';
  let repoSatTemp = '';
  let brainTemp = '';
  let srv: InstanciaSidecar | null = null;
  let mockLs: Server | null = null;
  const prevHome = process.env.VITRAL_HOME;
  const prevToken = process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
  const prevLsAddr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const prevCsrf = process.env.ANTIGRAVITY_CSRF_TOKEN;

  beforeEach(() => {
    homeTemp = mkdtempSync(join(tmpdir(), 'vitral-cmd-home-'));
    repoTemp = mkdtempSync(join(tmpdir(), 'vitral-cmd-repo-'));
    repoSatTemp = mkdtempSync(join(tmpdir(), 'vitral-cmd-sat-'));
    brainTemp = mkdtempSync(join(tmpdir(), 'vitral-cmd-brain-'));
    process.env.VITRAL_HOME = homeTemp;
    delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    delete process.env.ANTIGRAVITY_LS_ADDRESS;
    delete process.env.ANTIGRAVITY_CSRF_TOKEN;
  });

  afterEach(async () => {
    if (srv) {
      await srv.fechar();
      srv = null;
    }
    if (mockLs) {
      await new Promise<void>(resolve => mockLs!.close(() => resolve()));
      mockLs = null;
    }
    process.env.VITRAL_HOME = prevHome;
    if (prevToken === undefined) delete process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
    else process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN = prevToken;
    if (prevLsAddr === undefined) delete process.env.ANTIGRAVITY_LS_ADDRESS;
    else process.env.ANTIGRAVITY_LS_ADDRESS = prevLsAddr;
    if (prevCsrf === undefined) delete process.env.ANTIGRAVITY_CSRF_TOKEN;
    else process.env.ANTIGRAVITY_CSRF_TOKEN = prevCsrf;
    rmSync(homeTemp, { recursive: true, force: true });
    rmSync(repoTemp, { recursive: true, force: true });
    rmSync(repoSatTemp, { recursive: true, force: true });
    rmSync(brainTemp, { recursive: true, force: true });
  });

  it('expoe GET /api/comando-mobile/status sem vazar variaveis de ambiente ou tokens', async () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Core Demo', slug: 'core-demo', modo: 'externo', ehCore: true });
    process.env.ANTIGRAVITY_LS_ADDRESS = '127.0.0.1:49999';
    process.env.ANTIGRAVITY_CSRF_TOKEN = 'csrf-ultra-secreto-nao-expor';

    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp] });
    const resp = await fetch(`${srv.endereco}/api/comando-mobile/status`);
    assert.equal(resp.status, 200);
    const raw = await resp.text();
    assert.equal(raw.includes('csrf-ultra-secreto-nao-expor'), false);
    assert.equal(raw.includes('49999'), false);

    const json = JSON.parse(raw) as {
      tmuxDisponivel: boolean;
      sessoesTmux: unknown[];
      antigravityCreateDisponivel: boolean;
      claudeCliDisponivel: boolean;
      projetosDisponiveis: Array<{ slug: string; ehCore: boolean }>;
    };
    assert.equal(typeof json.tmuxDisponivel, 'boolean');
    assert.ok(Array.isArray(json.sessoesTmux));
    assert.equal(json.antigravityCreateDisponivel, true);
    assert.equal(typeof json.claudeCliDisponivel, 'boolean');
    assert.equal(json.projetosDisponiveis.length, 1);
    assert.equal(json.projetosDisponiveis[0].slug, 'core-demo');
    assert.equal(json.projetosDisponiveis[0].ehCore, true);
  });

  it('despacha ordem real via POST /api/ordens/despachar', async () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Projeto Ordem', slug: 'proj-ordem', modo: 'externo' });
    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp] });

    const resp = await fetch(`${srv.endereco}/api/ordens/despachar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        projetoSlug: 'proj-ordem',
        titulo: 'Implementar endpoint de status',
        para: 'time-a',
        repositorios: ['repo-api'],
        complexidade: 'alta',
        prioridade: 'P1',
        descricao: 'Entrega com token=segredo999 higienizado.',
      }),
    });
    assert.equal(resp.status, 200);
    const json = (await resp.json()) as {
      ok: boolean;
      projetoSlug: string;
      ordem: { id: string; titulo: string; complexidade: string; escopo: string };
    };
    assert.equal(json.ok, true);
    assert.equal(json.projetoSlug, 'proj-ordem');
    assert.equal(json.ordem.id, 'ORD-0001');
    assert.equal(json.ordem.complexidade, 'alta');
    assert.equal(json.ordem.escopo.includes('segredo999'), false);

    const estado = carregarEstadoProjeto('proj-ordem');
    assert.equal(estado.ordens.length, 1);
    assert.equal(estado.ordens[0].id, 'ORD-0001');
  });

  it('suporta mural, propagacao, ordem, conversa com degradacao graciosa e valida entradas', async () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Nucleo Central', slug: 'nucleo-central', modo: 'externo', ehCore: true });
    anexarProjeto({ caminhoRaiz: repoSatTemp, nome: 'Satelite Um', slug: 'sat-um', modo: 'externo' });
    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp] });

    const respVazio = await fetch(`${srv.endereco}/api/comando-mobile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ modo: 'mural', projetoSlug: 'sat-um', comando: '   ' }),
    });
    assert.equal(respVazio.status, 400);

    const respGigante = await fetch(`${srv.endereco}/api/comando-mobile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ modo: 'mural', projetoSlug: 'sat-um', comando: 'x'.repeat(8500) }),
    });
    assert.equal(respGigante.status, 400);

    const respTmuxRuim = await fetch(`${srv.endereco}/api/comando-mobile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        modo: 'tmux',
        projetoSlug: 'sat-um',
        sessaoTmux: '../invalido',
        comando: 'echo ok',
      }),
    });
    assert.ok(respTmuxRuim.status === 400 || respTmuxRuim.status === 503);

    const respMural = await fetch(`${srv.endereco}/api/comando-mobile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        modo: 'mural',
        projetoSlug: 'sat-um',
        comando: 'Diretriz de teste no mural local.',
      }),
    });
    assert.equal(respMural.status, 200);
    const jsonMural = (await respMural.json()) as { ok: boolean; propagado: boolean; mensagemId: string };
    assert.equal(jsonMural.ok, true);
    assert.equal(jsonMural.propagado, false);
    assert.ok(jsonMural.mensagemId.startsWith('MSG-'));

    const respTodos = await fetch(`${srv.endereco}/api/comando-mobile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        modo: 'mural',
        projetoSlug: 'todos',
        comando: 'Alinhamento global aos satelites.',
      }),
    });
    assert.equal(respTodos.status, 200);
    const jsonTodos = (await respTodos.json()) as { ok: boolean; propagado: boolean; totalDestinos: number };
    assert.equal(jsonTodos.ok, true);
    assert.equal(jsonTodos.propagado, true);
    assert.equal(jsonTodos.totalDestinos, 1);

    const respOrdem = await fetch(`${srv.endereco}/api/comando-mobile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        modo: 'ordem',
        projetoSlug: 'sat-um',
        titulo: 'Ajustar telemetria',
        complexidade: 'baixa',
        comando: 'Conferir exportacao de metricas.',
      }),
    });
    assert.equal(respOrdem.status, 200);
    const jsonOrdem = (await respOrdem.json()) as { ok: boolean; ordemId: string };
    assert.equal(jsonOrdem.ok, true);
    assert.equal(jsonOrdem.ordemId, 'ORD-0001');

    const respConv = await fetch(`${srv.endereco}/api/comando-mobile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        modo: 'conversa',
        projetoSlug: 'sat-um',
        incluirContextPack: true,
        comando: 'Revisar arquitetura de cache.',
      }),
    });
    assert.equal(respConv.status, 200);
    const jsonConv = (await respConv.json()) as {
      ok: boolean;
      conversaCriada: boolean;
      aviso?: string;
      mensagemId?: string;
    };
    assert.equal(jsonConv.ok, true);
    assert.equal(jsonConv.conversaCriada, false);
    assert.ok(Boolean(jsonConv.aviso));
    assert.ok(Boolean(jsonConv.mensagemId));
  });

  it('aciona CreateConversation com Context Pack quando credenciais existem no processo', async () => {
    const docsDir = join(repoTemp, 'docs-pack');
    mkdirSync(docsDir, { recursive: true });
    writeFileSync(join(docsDir, 'Arquitetura.md'), '# Arquitetura\n\nPipeline de cache local.\n', 'utf8');
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Pack Demo', slug: 'pack-demo', modo: 'externo' });
    vincularFontesExternas('pack-demo', { pastasDocumentos: [docsDir] });

    let recebidoHeaderProto = '';
    let recebidoHeaderCsrf = '';
    let recebidoBody = '';
    mockLs = createServer((req, res) => {
      if (req.method === 'POST' && req.url === '/product.v1.ConversationService/CreateConversation') {
        recebidoHeaderProto = String(req.headers['connect-protocol-version'] ?? '');
        recebidoHeaderCsrf = String(req.headers['x-antigravity-csrf-token'] ?? '');
        let corpo = '';
        req.on('data', chunk => {
          corpo += chunk;
        });
        req.on('end', () => {
          recebidoBody = corpo;
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ conversationId: 'conv-teste-1234' }));
        });
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>(resolve => mockLs!.listen(0, '127.0.0.1', () => resolve()));
    const addr = mockLs.address() as { port: number };
    process.env.ANTIGRAVITY_LS_ADDRESS = `127.0.0.1:${addr.port}`;
    process.env.ANTIGRAVITY_CSRF_TOKEN = 'csrf-mock-interno';

    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp] });
    await fetch(`${srv.endereco}/api/memoria/reindexar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projeto: 'pack-demo' }),
    });

    const resp = await fetch(`${srv.endereco}/api/comando-mobile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        modo: 'conversa',
        projetoSlug: 'pack-demo',
        titulo: 'Nova investigacao',
        incluirContextPack: true,
        comando: 'Auditar pipeline de cache.',
      }),
    });
    assert.equal(resp.status, 200);
    const raw = await resp.text();
    assert.equal(raw.includes('csrf-mock-interno'), false);

    const json = JSON.parse(raw) as {
      ok: boolean;
      conversaCriada: boolean;
      conversationId?: string;
      contextPackIncluido?: boolean;
    };
    assert.equal(json.ok, true);
    assert.equal(json.conversaCriada, true);
    assert.equal(json.conversationId, 'conv-teste-1234');
    assert.equal(json.contextPackIncluido, true);
    assert.equal(recebidoHeaderProto, '1');
    assert.equal(recebidoHeaderCsrf, 'csrf-mock-interno');
    assert.ok(recebidoBody.includes('Arquitetura'));
  });

  it('exige token de dispositivo remoto nas rotas de mutacao do comando mobile', async () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Auth Demo', slug: 'auth-demo', modo: 'externo' });
    const authPath = join(homeTemp, 'auth.json');
    const tokenDisp = obterOuCriarTokenDispositivo(authPath).tokenDispositivo;
    srv = await iniciarServidorSidecar({ porta: 0, brainDirs: [brainTemp], authPath });

    const origemRemota = 'https://host-teste.tailnet.ts.net';

    const semTokenCmd = await fetch(`${srv.endereco}/api/comando-mobile`, {
      method: 'POST',
      headers: { origin: origemRemota, 'content-type': 'application/json' },
      body: JSON.stringify({ modo: 'mural', projetoSlug: 'auth-demo', comando: 'Teste remoto' }),
    });
    assert.equal(semTokenCmd.status, 401);
    const bodySemTokenCmd = (await semTokenCmd.json()) as { codigo?: string };
    assert.equal(bodySemTokenCmd.codigo, 'TOKEN_REMOTO_REQUERIDO');

    const semTokenOrd = await fetch(`${srv.endereco}/api/ordens/despachar`, {
      method: 'POST',
      headers: { origin: origemRemota, 'content-type': 'application/json' },
      body: JSON.stringify({ projetoSlug: 'auth-demo', titulo: 'Ordem remota' }),
    });
    assert.equal(semTokenOrd.status, 401);

    const comTokenCmd = await fetch(`${srv.endereco}/api/comando-mobile`, {
      method: 'POST',
      headers: {
        origin: origemRemota,
        'content-type': 'application/json',
        'x-vitral-device-token': tokenDisp,
      },
      body: JSON.stringify({ modo: 'mural', projetoSlug: 'auth-demo', comando: 'Teste autenticado' }),
    });
    assert.equal(comTokenCmd.status, 200);

    const comTokenOrd = await fetch(`${srv.endereco}/api/ordens/despachar`, {
      method: 'POST',
      headers: {
        origin: origemRemota,
        'content-type': 'application/json',
        'x-vitral-device-token': tokenDisp,
      },
      body: JSON.stringify({ projetoSlug: 'auth-demo', titulo: 'Ordem autenticada' }),
    });
    assert.equal(comTokenOrd.status, 200);
  });
});
