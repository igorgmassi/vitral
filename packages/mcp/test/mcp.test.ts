import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { anexarProjeto, vincularFontesExternas } from '@vitral/core';
import { TOOLS_MCP, processarMensagemMcp } from '../src/server.js';

describe('@vitral/mcp', () => {
  let homeTemp = '';
  let repoTemp = '';
  let vaultTemp = '';
  const prevHome = process.env.VITRAL_HOME;

  beforeEach(() => {
    homeTemp = mkdtempSync(join(tmpdir(), 'vitral-mcp-home-'));
    repoTemp = mkdtempSync(join(tmpdir(), 'vitral-mcp-repo-'));
    vaultTemp = mkdtempSync(join(tmpdir(), 'vitral-mcp-vault-'));
    process.env.VITRAL_HOME = homeTemp;

    mkdirSync(join(vaultTemp, '10-Arquitetura'), { recursive: true });
    writeFileSync(join(vaultTemp, 'Home.md'), '# Home\n\n- [[Guia-Auth]]\n', 'utf8');
    writeFileSync(
      join(vaultTemp, '10-Arquitetura', 'Guia-Auth.md'),
      '---\ntags: [auth, seguranca]\n---\n# Guia de Autenticacao\n\nFluxo de token local seguro e [[Home]].\n',
      'utf8',
    );

    anexarProjeto({
      caminhoRaiz: repoTemp,
      nome: 'Projeto MCP',
      slug: 'projeto-mcp',
      modo: 'externo',
    });
    vincularFontesExternas('projeto-mcp', {
      pastasDocumentos: [vaultTemp],
      pastaObsidian: vaultTemp,
      arquivoEstadoObsidian: 'Estado-Vivo-MCP.md',
    });
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.VITRAL_HOME;
    else process.env.VITRAL_HOME = prevHome;
    rmSync(homeTemp, { recursive: true, force: true });
    rmSync(repoTemp, { recursive: true, force: true });
    rmSync(vaultTemp, { recursive: true, force: true });
  });

  it('expoe ferramentas seguras sem responder_apr ou mutacao de manifesto', () => {
    const init = processarMensagemMcp({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26' },
    });
    assert.ok(init?.result);

    const list = processarMensagemMcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (list?.result as { tools: typeof TOOLS_MCP }).tools;
    const nomes = tools.map(t => t.name);
    assert.equal(nomes.includes('vitral_listar_projetos'), true);
    assert.equal(nomes.includes('vitral_despachar_ordem'), true);
    assert.equal(nomes.includes('vitral_pedir_apr'), true);
    assert.equal(nomes.includes('vitral_core_painel'), true);
    assert.equal(nomes.includes('vitral_core_propagar'), true);
    assert.equal(nomes.includes('vitral_verificar_regras'), true);
    assert.equal(nomes.includes('vitral_auditar_contexto'), true);
    assert.equal(nomes.includes('vitral_consultar_par'), true);
    assert.equal(nomes.length, 16);
    assert.equal(nomes.some(n => n.includes('responder_apr') || n.includes('aprovar')), false);

    const notif = processarMensagemMcp({ jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.equal(notif, null);
  });

  it('executa ciclo completo de coordenacao, busca conhecimento e sync Obsidian via tools/call e resources', () => {
    const callTool = (id: number, name: string, args: Record<string, unknown>) => {
      const resp = processarMensagemMcp({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name, arguments: args },
      });
      const res = resp?.result as { isError?: boolean; content: Array<{ text: string }> };
      assert.equal(Boolean(res.isError), false, res.content[0]?.text);
      return JSON.parse(res.content[0].text);
    };

    const projetos = callTool(10, 'vitral_listar_projetos', {});
    assert.equal(projetos.projetoAtivo, 'projeto-mcp');

    const ordem = callTool(11, 'vitral_despachar_ordem', {
      titulo: 'Integrar autenticacao local',
      timeId: 'time-a',
      complexidade: 'alta',
    });
    assert.equal(ordem.id, 'ORD-0001');

    const atualizada = callTool(12, 'vitral_atualizar_ordem', {
      ordemId: 'ORD-0001',
      status: 'em_andamento',
      etapa: 2,
      nota: 'Implementacao em curso',
    });
    assert.equal(atualizada.status, 'em_andamento');

    const apr = callTool(13, 'vitral_pedir_apr', {
      de: 'time-a',
      titulo: 'Aprovar merge da entrega',
      tipo: 'MERGE',
      ordemId: 'ORD-0001',
    });
    assert.equal(apr.id, 'APR-0001');

    const msg = callTool(14, 'vitral_mural_enviar', {
      de: 'orquestrador',
      assunto: 'Sincronia inicial concluida',
    });
    assert.equal(msg.id, 'MSG-0001');

    const busca = callTool(15, 'vitral_buscar_conhecimento', {
      consulta: 'token local seguro',
    });
    assert.equal(busca.resultados.some((r: { titulo: string }) => r.titulo.includes('Guia Auth')), true);

    const ctxPack = callTool(19, 'vitral_context_pack', {
      ordemId: 'ORD-0001',
    });
    assert.equal(ctxPack.ordemId, 'ORD-0001');
    assert.ok(ctxPack.resumoTexto.includes('ORD-0001'));

    const finops = callTool(20, 'vitral_finops_resumo', {});
    assert.equal(finops.projeto, 'projeto-mcp');
    assert.ok(Array.isArray(finops.porNo));
    assert.ok(Array.isArray(finops.recomendacoes));

    const sync = callTool(16, 'vitral_sincronizar_obsidian', {});
    assert.equal(sync.sincronizado, true);
    assert.equal(existsSync(sync.caminho), true);
    const md = readFileSync(sync.caminho, 'utf8');
    assert.ok(md.includes('ORD-0001'));
    assert.ok(md.includes('APR-0001'));

    const resList = processarMensagemMcp({ jsonrpc: '2.0', id: 17, method: 'resources/list' });
    const recursos = (resList?.result as { resources: Array<{ uri: string }> }).resources;
    assert.equal(recursos.some(r => r.uri === 'vitral://projeto/projeto-mcp/estado'), true);

    const resRead = processarMensagemMcp({
      jsonrpc: '2.0',
      id: 18,
      method: 'resources/read',
      params: { uri: 'vitral://projeto/projeto-mcp/grafo' },
    });
    const contents = (resRead?.result as { contents: Array<{ text: string }> }).contents;
    assert.ok(contents[0].text.includes('Guia-Auth.md'));

    const dirCore = mkdtempSync(join(tmpdir(), 'vitral-mcp-core-'));
    try {
      anexarProjeto({
        caminhoRaiz: dirCore,
        nome: 'Core MCP',
        slug: 'core-mcp',
        modo: 'externo',
        ehCore: true,
      });
      const prop = callTool(21, 'vitral_core_propagar', {
        projetoCore: 'core-mcp',
        assunto: 'Padrao global via MCP Core',
        publicarRegra: true,
      });
      assert.equal(prop.propagacaoId, 'PROP-0001');
      assert.equal(prop.totalDestinos, 1);

      const painel = callTool(22, 'vitral_core_painel', { projetoCore: 'core-mcp' });
      assert.equal(painel.totais.totalProjetos, 2);
      assert.equal(painel.aprsPendentes.length, 1);
      assert.equal(painel.propagacoes.length, 1);

      const regrasCheck = callTool(23, 'vitral_verificar_regras', { projeto: 'projeto-mcp' });
      assert.equal(typeof regrasCheck.hashRegrasVigente, 'string');
      assert.equal(regrasCheck.hashRegrasVigente.length, 12);

      const ctxCheck = callTool(24, 'vitral_auditar_contexto', { projeto: 'projeto-mcp' });
      assert.equal(ctxCheck.limiares.nucleo, 250_000);
      assert.equal(ctxCheck.limiares.orquestrador, 350_000);
      assert.equal(ctxCheck.limiares.time, 450_000);

      const p2pCheck = callTool(25, 'vitral_consultar_par', {
        projeto: 'projeto-mcp',
        de: 'time-a',
        para: 'nuc-guia-de-arquitetura',
        tipoDestino: 'nucleo',
        assunto: 'Contrato de autenticacao',
        mensagem: 'O token expira em quantos minutos?',
      });
      assert.equal(p2pCheck.turnoAtual, 1);
      assert.equal(p2pCheck.maxTurnos, 1);
    } finally {
      rmSync(dirCore, { recursive: true, force: true });
    }
  });

  it('responde JSON-RPC via subprocesso stdio real', async () => {
    const pastaAtual = dirname(fileURLToPath(import.meta.url));
    const binPath = resolve(pastaAtual, '../src/index.js');

    const saida = await new Promise<string>((aceitar, recusar) => {
      const proc = spawn(process.execPath, [binPath], {
        env: { ...process.env, VITRAL_HOME: homeTemp },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let out = '';
      let err = '';
      proc.stdout.on('data', d => {
        out += d.toString();
      });
      proc.stderr.on('data', d => {
        err += d.toString();
      });
      proc.on('error', recusar);
      proc.on('close', code => {
        if (code !== 0 && !out) {
          recusar(new Error(`Subprocesso MCP falhou (${code}): ${err}`));
          return;
        }
        aceitar(out);
      });

      const reqs = [
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }),
        JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'vitral_listar_projetos', arguments: {} } }),
      ].join('\n') + '\n';
      proc.stdin.end(reqs);
    });

    const linhas = saida
      .trim()
      .split('\n')
      .map(l => JSON.parse(l) as { id: number; result?: unknown });
    assert.equal(linhas.length, 2);
    assert.equal(linhas[0].id, 1);
    assert.equal(linhas[1].id, 2);
    const payload = JSON.parse((linhas[1].result as { content: Array<{ text: string }> }).content[0].text);
    assert.equal(payload.projetoAtivo, 'projeto-mcp');
  });
});
