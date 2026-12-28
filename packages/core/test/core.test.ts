import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  alternarFavoritoProjeto,
  alternarOrdemRevisada,
  anexarProjeto,
  atualizarOrdem,
  auditarContexto,
  avaliarGcWorktrees,
  buscarMemoriaProjeto,
  calcularTelemetriaOrdens,
  calibrarEsforcoEmLote,
  calibrarModeloNo,
  carregarEstadoProjeto,
  coletarRadarGitProjeto,
  comLockArquivoSync,
  confirmarSyncRegra,
  confirmarSyncRegraDetalhado,
  consultarPar,
  despacharOrdem,
  detectarTransporte,
  enfileirarEventoTransporte,
  enviarMensagemMural,
  estimarCustoTokensUsd,
  executarWatchdog,
  exportarOtlpFinOps,
  extrairFamiliaEsforco,
  formatarNomeModeloCurto,
  gerarPainelCoreConsolidado,
  gerarRelatorioFinOps,
  lerDiffGitSeguro,
  lerDocumentoSeguro,
  lerInboxTransporte,
  lerIndiceProjetos,
  lerMarkdownOrdem,
  lerTelemetriaTranscriptConversa,
  listarDocumentosProjeto,
  listarEventosReplay,
  listarPropagacoesCore,
  montarContextPack,
  obterCaminhosProjeto,
  pedirAprovacao,
  propagarDoCoreParaProjetos,
  publicarRegra,
  registrarNo,
  registrarTelemetriaOrdem,
  resolverDestinoObsidian,
  responderAprovacao,
  sanitizarTexto,
  sincronizarIndiceMemoriaProjeto,
  sincronizarNotaVivaObsidian,
  sugerirConexoesMemoria,
  verificarRegras,
  vincularFontesExternas,
} from '../src/index.js';

describe('@vitral/core', () => {
  let homeTemp = '';
  let repoTemp = '';
  const prevHome = process.env.VITRAL_HOME;

  beforeEach(() => {
    homeTemp = mkdtempSync(join(tmpdir(), 'vitral-home-'));
    repoTemp = mkdtempSync(join(tmpdir(), 'vitral-repo-'));
    process.env.VITRAL_HOME = homeTemp;
  });

  afterEach(() => {
    process.env.VITRAL_HOME = prevHome;
    rmSync(homeTemp, { recursive: true, force: true });
    rmSync(repoTemp, { recursive: true, force: true });
  });

  it('anexa projeto em modo híbrido e externo isolando o estado vivo em VITRAL_HOME', () => {
    const res = anexarProjeto({
      caminhoRaiz: repoTemp,
      nome: 'Projeto Teste',
      repositorios: [
        { nome: 'api', caminho: join(repoTemp, 'api'), branchBase: 'main' },
        { nome: 'web', caminho: join(repoTemp, 'web'), branchBase: 'main' },
      ],
      modo: 'hibrido',
      adaptador: 'local-markdown',
      autonomia: 'local-apenas',
    });

    assert.equal(res.entrada.slug, 'projeto-teste');
    assert.equal(existsSync(join(repoTemp, '.vitral', 'projeto.json')), true);
    assert.equal(existsSync(join(homeTemp, 'projetos', 'projeto-teste', 'ordens', 'indice.json')), true);

    const extDir = mkdtempSync(join(tmpdir(), 'vitral-ext-'));
    try {
      const resExt = anexarProjeto({
        caminhoRaiz: extDir,
        nome: 'Projeto Externo',
        modo: 'externo',
      });
      assert.equal(existsSync(join(extDir, '.vitral')), false);
      assert.equal(existsSync(resExt.entrada.caminhoManifesto), true);
    } finally {
      rmSync(extDir, { recursive: true, force: true });
    }
  });

  it('bloqueia colisão de repositório entre times diferentes e permite com forcar', () => {
    anexarProjeto({
      caminhoRaiz: repoTemp,
      nome: 'Aurora Demo',
      repositorios: [
        { nome: 'api', caminho: repoTemp, branchBase: 'develop' },
        { nome: 'web', caminho: repoTemp, branchBase: 'develop' },
      ],
      timesPadrao: 2,
    });

    const ord1 = despacharOrdem('aurora-demo', {
      titulo: 'Checkout inicial',
      timeId: 'time-a',
      repositorios: ['api'],
    });
    assert.equal(ord1.id, 'ORD-0001');

    assert.throws(
      () =>
        despacharOrdem('aurora-demo', {
          titulo: 'Middleware paralelo',
          timeId: 'time-b',
          repositorios: ['api'],
        }),
      /COLISAO_REPO/,
    );

    const ord2 = despacharOrdem('aurora-demo', {
      titulo: 'Middleware paralelo isolado',
      timeId: 'time-b',
      repositorios: ['api'],
      forcar: true,
    });
    assert.ok(ord2.colisaoCom?.includes('ORD-0001'));

    atualizarOrdem('aurora-demo', ord1.id, { status: 'concluida', etapa: 5, nota: 'Finalizada' });
    const estado = carregarEstadoProjeto('aurora-demo');
    const timeA = estado.registro.nos.find(n => n.id === 'time-a');
    assert.equal(timeA?.ordemAtual, null);
    assert.equal(timeA?.estado, 'IDLE');
  });

  it('executa ciclo de APR, calibracao de modelo, regras vN e sanitizacao de PII/segredos', () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Faro Demo', timesPadrao: 1 });

    const apr = pedirAprovacao('faro-demo', {
      de: 'time-a',
      tipo: 'ARQUITETURA',
      titulo: 'Adotar streaming no parser',
      recomendacao: 'Aprovar streaming',
    });
    assert.equal(apr.id, 'APR-0001');
    assert.equal(apr.status, 'pendente');

    const decidida = responderAprovacao('faro-demo', apr.id, 'aprovada', 'Ok pode seguir');
    assert.equal(decidida.status, 'aprovada');

    const noCalibrado = calibrarModeloNo('faro-demo', 'time-a', 'Neon High');
    assert.equal(noCalibrado.modelo, 'Neon High');

    const regra = publicarRegra('faro-demo', 'Exigir testes unitários verdes antes do merge', 'orquestrador');
    assert.equal(regra.versao, 'v2');

    let estado = carregarEstadoProjeto('faro-demo');
    const timeAntes = estado.registro.nos.find(n => n.id === 'time-a');
    assert.equal(timeAntes?.syncRegras, 'v1');
    assert.ok(estado.alertas.some(a => a.includes('SYNC:')));

    confirmarSyncRegra('faro-demo', 'time-a');
    estado = carregarEstadoProjeto('faro-demo');
    const timeDepois = estado.registro.nos.find(n => n.id === 'time-a');
    assert.equal(timeDepois?.syncRegras, 'v2');

    const msg = enviarMensagemMural('faro-demo', {
      de: 'time-a',
      assunto: 'Contato pessoa@exemplo.com token=abc123xyz',
    });
    assert.equal(msg.assunto.includes('pessoa@exemplo.com'), false);
    assert.equal(msg.assunto.includes('abc123xyz'), false);
    assert.equal(sanitizarTexto('CPF 123.456.789-00'), 'CPF [cpf]');
  });

  it('vincula fontes externas normalizando orquestrador/times, ordens resumidas e evidencias em subpastas', () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Vortex Demo', timesPadrao: 1 });

    const fedExterna = mkdtempSync(join(tmpdir(), 'vitral-fed-ext-'));
    const evidExterna = mkdtempSync(join(tmpdir(), 'vitral-evid-ext-'));
    try {
      mkdirSync(join(fedExterna, 'ordens'), { recursive: true });
      mkdirSync(join(evidExterna, 'US-101'), { recursive: true });

      writeFileSync(
        join(fedExterna, 'registro-times.json'),
        JSON.stringify({
          versaoProtocolo: '2.0',
          ultimaVersaoRegras: 'v9',
          orquestrador: {
            id: 'orquestrador',
            nome: 'Orquestrador',
            status: 'ocupado',
            focoAtual: 'Coordenando entregas',
            ultimaSincronizacaoRegras: 'v9',
          },
          times: [
            {
              id: 'time-a',
              nome: 'Time Alpha',
              prefixoWorktree: 'ta-',
              especialidade: 'Full-stack',
              status: 'ocupado',
              ordemAtual: 'ORD-0042',
              faseAtual: 'implementacao',
              focoAtual: 'Implementando US-101',
              ultimaSincronizacaoRegras: 'v9',
            },
            {
              id: 'guia',
              nome: 'Guia',
              prefixoWorktree: 'sem-worktree',
              especialidade: 'Arquitetura somente leitura',
              status: 'ocioso',
              ultimaSincronizacaoRegras: 'v8',
            },
          ],
        }),
        'utf8',
      );

      writeFileSync(
        join(fedExterna, 'ordens', 'indice.json'),
        JSON.stringify({
          ordens: [
            {
              id: 'ORD-0042',
              titulo: 'Fluxo de checkout',
              timeId: 'time-a',
              status: 'em_andamento',
              complexidade: 'media',
              repositorios: ['api'],
              usAdo: 'US #101',
              notaStatus: 'Ajuste de contrato concluído',
            },
          ],
        }),
        'utf8',
      );

      writeFileSync(join(fedExterna, 'aprovacoes.json'), JSON.stringify({ aprovacoes: [] }), 'utf8');
      writeFileSync(join(evidExterna, 'US-101', '01-tela.png'), 'png-falso', 'utf8');

      const manifestoAtualizado = vincularFontesExternas('vortex-demo', {
        pastaFederacao: fedExterna,
        pastaEvidencias: evidExterna,
      });
      assert.equal(manifestoAtualizado.fontesExternas?.pastaFederacao, fedExterna);
      assert.equal(manifestoAtualizado.fontesExternas?.pastaEvidencias, evidExterna);

      const estado = carregarEstadoProjeto('vortex-demo');
      assert.equal(estado.registro.ultimaVersaoRegras, 'v9');
      assert.equal(estado.registro.nos.length, 3);
      const timeAlpha = estado.registro.nos.find(n => n.id === 'time-a');
      const nucleoGuia = estado.registro.nos.find(n => n.id === 'guia');
      assert.equal(timeAlpha?.tipo, 'time');
      assert.equal(timeAlpha?.estado, 'RUNNING');
      assert.equal(nucleoGuia?.tipo, 'nucleo');
      assert.equal(estado.ordens.length, 1);
      assert.equal(estado.ordens[0].referenciaBoard, 'US #101');
      assert.equal(estado.ordens[0].etapa, 3);
      assert.equal(estado.evidencias.length, 1);
      assert.equal(estado.evidencias[0].arquivo, 'US-101/01-tela.png');
      assert.equal(estado.evidencias[0].grupo, 'US-101');

      const syncRes = confirmarSyncRegraDetalhado('vortex-demo', 'guia');
      assert.equal(syncRes.versao, 'v9');
      assert.equal(syncRes.atualizados.length, 1);
      assert.equal(syncRes.atualizados[0].id, 'guia');
      assert.equal(syncRes.atualizados[0].de, 'v8');
      assert.equal(syncRes.atualizados[0].para, 'v9');

      const rawAposSync = JSON.parse(readFileSync(join(fedExterna, 'registro-times.json'), 'utf8'));
      const guiaRaw = rawAposSync.times.find((t: Record<string, unknown>) => t.id === 'guia');
      assert.equal(guiaRaw.ultimaSincronizacaoRegras, 'v9');
      assert.equal(guiaRaw.especialidade, 'Arquitetura somente leitura');

      const estadoAposSync = carregarEstadoProjeto('vortex-demo');
      assert.equal(estadoAposSync.registro.nos.find(n => n.id === 'guia')?.syncRegras, 'v9');

      const pubExt = publicarRegra('vortex-demo', 'Regra de teste externa', 'orquestrador');
      assert.equal(pubExt.versao, 'v10');
      const rawAposPub = JSON.parse(readFileSync(join(fedExterna, 'registro-times.json'), 'utf8'));
      assert.equal(rawAposPub.ultimaVersaoRegras, 'v10');
      assert.equal(rawAposPub.orquestrador.ultimaSincronizacaoRegras, 'v10');
      assert.ok(readFileSync(join(fedExterna, 'regras-changelog.md'), 'utf8').includes('Regra de teste externa'));
      assert.ok(existsSync(join(fedExterna, 'mensagens', 'MSG-0001.md')));

      const msgExt = enviarMensagemMural('vortex-demo', {
        de: 'orquestrador',
        para: 'todos',
        assunto: 'Aviso no mural externo',
      });
      assert.equal(msgExt.id, 'MSG-0002');
      assert.ok(existsSync(join(fedExterna, 'mensagens', 'MSG-0002.md')));
      assert.ok(readFileSync(join(fedExterna, 'mural-inter-times.md'), 'utf8').includes('Aviso no mural externo'));

      writeFileSync(
        join(fedExterna, 'ordens', 'ORD-0042.md'),
        '# ORD-0042 — Fluxo de checkout\n\nImplementar compartilhamento.\n',
        'utf8',
      );
      const detOrd = lerMarkdownOrdem('vortex-demo', 'ORD-0042');
      assert.ok(detOrd.conteudo.includes('Implementar compartilhamento'));
      assert.equal(detOrd.evidenciasRelacionadas.length, 1);
      assert.equal(detOrd.evidenciasRelacionadas[0].arquivo, 'US-101/01-tela.png');

      const estadoMetricas = carregarEstadoProjeto('vortex-demo');
      assert.equal(estadoMetricas.metricas?.totalOrdens, 1);
      assert.equal(estadoMetricas.metricas?.porRepositorio[0]?.repositorio, 'api');
      assert.ok((estadoMetricas.timeline?.length ?? 0) >= 3);
    } finally {
      rmSync(fedExterna, { recursive: true, force: true });
      rmSync(evidExterna, { recursive: true, force: true });
    }
  });

  it('lista/le documentos com seguranca e coleta radar git + diff em repositorio temporario', () => {
    const docsDir = mkdtempSync(join(tmpdir(), 'vitral-docs-'));
    try {
      execFileSync('git', ['init', '-b', 'main'], { cwd: repoTemp, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.email', 'dev@exemplo.local'], { cwd: repoTemp, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.name', 'Dev Teste'], { cwd: repoTemp, stdio: 'ignore' });
      writeFileSync(join(repoTemp, 'README.md'), '# Repo Teste\nLinha 1\n', 'utf8');
      execFileSync('git', ['add', 'README.md'], { cwd: repoTemp, stdio: 'ignore' });
      execFileSync('git', ['commit', '-m', 'Commit inicial'], { cwd: repoTemp, stdio: 'ignore' });
      writeFileSync(join(repoTemp, 'README.md'), '# Repo Teste\nLinha 1\nLinha 2\n', 'utf8');

      mkdirSync(join(docsDir, 'documentacao'), { recursive: true });
      mkdirSync(join(docsDir, 'backups'), { recursive: true });
      writeFileSync(join(docsDir, 'contrato-api.md'), '# Contrato\n\nToken=segredo123', 'utf8');
      writeFileSync(join(docsDir, 'documentacao', 'mapa-fluxo.html'), '<html><body>Mapa</body></html>', 'utf8');
      writeFileSync(join(docsDir, 'backups', 'ignorado.md'), '# Ignorar', 'utf8');

      anexarProjeto({
        caminhoRaiz: repoTemp,
        nome: 'Atlas Demo',
        repositorios: [{ nome: 'atlas', caminho: repoTemp, branchBase: 'main' }],
      });
      vincularFontesExternas('atlas-demo', { pastasDocumentos: [docsDir] });

      const docs = listarDocumentosProjeto('atlas-demo');
      assert.equal(docs.length, 2);
      assert.equal(docs.some(d => d.categoria === 'contrato'), true);
      assert.equal(docs.some(d => d.categoria === 'mapa'), true);
      assert.equal(docs.some(d => d.nome === 'ignorado.md'), false);

      const docContrato = docs.find(d => d.nome === 'contrato-api.md')!;
      const lido = lerDocumentoSeguro('atlas-demo', docContrato.origemIdx, docContrato.caminhoRelativo);
      assert.equal(lido.tipo, 'markdown');
      assert.equal(lido.conteudoTexto?.includes('segredo123'), false);

      assert.throws(() => lerDocumentoSeguro('atlas-demo', 0, '../fora.md'), /inválido|fora/i);

      const radar = coletarRadarGitProjeto('atlas-demo');
      assert.equal(radar.repositorios.length, 1);
      assert.equal(radar.repositorios[0].branchAtual, 'main');
      const wt = radar.repositorios[0].worktrees[0];
      assert.ok(wt.commits.length >= 1);
      assert.equal(wt.alterados.some(a => a.caminho === 'README.md'), true);

      const diffArq = lerDiffGitSeguro('atlas-demo', wt.caminho, { arquivo: 'README.md' });
      assert.ok(diffArq.diff.includes('+Linha 2'));

      const diffCommit = lerDiffGitSeguro('atlas-demo', wt.caminho, { commit: wt.commits[0].hash });
      assert.ok(diffCommit.diff.includes('Commit inicial'));
    } finally {
      rmSync(docsDir, { recursive: true, force: true });
    }
  });

  it('normaliza nome de modelo e le telemetria recente de transcript.jsonl com sanitizacao', () => {
    assert.equal(formatarNomeModeloCurto('gemini-4-hydrogen-tiered-xhigh'), 'Hydrogen XHigh');
    assert.equal(formatarNomeModeloCurto('gemini-4-neon-high'), 'Neon High');

    const brainDir = mkdtempSync(join(tmpdir(), 'vitral-brain-'));
    const convId = '11111111-2222-3333-4444-555555555555';
    try {
      const logDir = join(brainDir, convId, '.system_generated', 'logs');
      mkdirSync(logDir, { recursive: true });
      const tsAgora = new Date().toISOString();
      const linhas = [
        JSON.stringify({
          type: 'PLANNER_RESPONSE',
          model: 'gemini-4-neon-high',
          created_at: tsAgora,
          input_tokens: 1000,
          output_tokens: 200,
          cache_read_tokens: 9000,
          content: '# Analisando\nRevisando entrega com contato dev@empresa.local',
        }),
        JSON.stringify({
          type: 'PLANNER_RESPONSE',
          model: 'gemini-4-hydrogen-tiered-xhigh',
          created_at: tsAgora,
          input_tokens: 500,
          output_tokens: 100,
          cache_read_tokens: 4500,
          tool_calls: [
            {
              name: 'update_focus',
              arguments: { focus: 'Validando arquitetura da ordem' },
            },
          ],
        }),
      ];
      writeFileSync(join(logDir, 'transcript.jsonl'), `${linhas.join('\n')}\n`, 'utf8');

      const tel = lerTelemetriaTranscriptConversa(convId, [brainDir]);
      assert.ok(tel);
      assert.equal(tel.modelo, 'Hydrogen XHigh');
      assert.equal(tel.atividadeAtual, 'Validando arquitetura da ordem');
      assert.equal(tel.ativoRecentemente, true);
      assert.equal(tel.tokens?.entradaTotal, 1500);
      assert.equal(tel.tokens?.saidaTotal, 300);
      assert.equal(tel.tokens?.cacheLeituraTotal, 13500);
      assert.equal(tel.tokens?.turnosTotal, 2);
      assert.equal(tel.tokens?.turnosHoje, 2);
      assert.equal(tel.tokens?.taxaCachePct, 90);
      assert.ok((tel.ultimosPassos?.length ?? 0) >= 2);
      assert.equal(tel.ultimosPassos?.[0]?.tipo, 'foco');
      assert.equal(tel.ultimosPassos?.[1]?.tipo, 'resposta');

      anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Fav Demo' });
      const prefs1 = alternarFavoritoProjeto('fav-demo', {
        id: 'doc:0:mapa.md',
        tipo: 'documento',
        titulo: 'Mapa',
        alvo: 'mapa.md',
        origemIdx: 0,
      });
      assert.equal(prefs1.favoritos.length, 1);
      const prefs2 = alternarOrdemRevisada('fav-demo', 'ORD-0001', true);
      assert.ok(prefs2.ordensRevisadas['ORD-0001']);
      const prefs3 = alternarFavoritoProjeto('fav-demo', {
        id: 'doc:0:mapa.md',
        tipo: 'documento',
        titulo: 'Mapa',
        alvo: 'mapa.md',
        origemIdx: 0,
      });
      assert.equal(prefs3.favoritos.length, 0);
    } finally {
      rmSync(brainDir, { recursive: true, force: true });
    }
  });

  it('suporta lock de arquivo, transporte plugavel, watchdog, telemetria, colisao externa e gc de worktrees', () => {
    const wtRoot = mkdtempSync(join(tmpdir(), 'vitral-gc-'));
    try {
      execFileSync('git', ['init', '-b', 'develop'], { cwd: repoTemp, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.email', 'dev@exemplo.local'], { cwd: repoTemp, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.name', 'Dev Teste'], { cwd: repoTemp, stdio: 'ignore' });
      writeFileSync(join(repoTemp, 'app.ts'), 'export const v = 1;\n', 'utf8');
      execFileSync('git', ['add', '.'], { cwd: repoTemp, stdio: 'ignore' });
      execFileSync('git', ['commit', '-m', 'Base develop'], { cwd: repoTemp, stdio: 'ignore' });

      const wtColisao = join(wtRoot, 'ta-feature-1');
      execFileSync('git', ['worktree', 'add', '-b', 'ta/1', wtColisao, 'develop'], { cwd: repoTemp, stdio: 'ignore' });
      writeFileSync(join(wtColisao, 'app.ts'), 'export const v = 2;\n', 'utf8');
      execFileSync('git', ['add', '.'], { cwd: wtColisao, stdio: 'ignore' });
      execFileSync('git', ['commit', '-m', 'Mudanca no worktree'], { cwd: wtColisao, stdio: 'ignore' });

      const wtEfemero = join(wtRoot, 'tb-previa-123');
      execFileSync('git', ['worktree', 'add', '--detach', wtEfemero, 'develop'], { cwd: repoTemp, stdio: 'ignore' });

      writeFileSync(join(repoTemp, 'app.ts'), 'export const v = 99;\n', 'utf8');
      execFileSync('git', ['add', '.'], { cwd: repoTemp, stdio: 'ignore' });
      execFileSync('git', ['commit', '-m', 'Concorrente na develop'], { cwd: repoTemp, stdio: 'ignore' });

      anexarProjeto({
        caminhoRaiz: repoTemp,
        nome: 'Orq Pro',
        timesPadrao: 2,
        repositorios: [{ nome: 'app', caminho: repoTemp, branchBase: 'develop' }],
      });

      const lockRes = comLockArquivoSync(join(homeTemp, 'teste.json'), () => 42);
      assert.equal(lockRes, 42);

      assert.equal(detectarTransporte('claude-teams'), 'claude-teams');
      enfileirarEventoTransporte('orq-pro', {
        para: 'time-a',
        assunto: 'Executar ordem com contato user@exemplo.com',
        corpo: 'Detalhes da ordem',
        modo: 'claude-teams',
      });
      const inbox = lerInboxTransporte('orq-pro', 'time-a');
      assert.equal(inbox.length, 1);
      assert.equal(inbox[0].assunto.includes('user@exemplo.com'), false);

      publicarRegra('orq-pro', 'Regra v2 watchdog');
      despacharOrdem('orq-pro', {
        titulo: 'Ordem telemetria',
        timeId: 'time-a',
        repositorios: ['app'],
      });
      const diags = executarWatchdog('orq-pro', 0);
      assert.equal(diags.some(d => d.codigo === 'SYNC_ATRASADO'), true);
      assert.equal(diags.some(d => d.codigo === 'NUDGE_RECOMENDADO'), true);

      atualizarOrdem('orq-pro', 'ORD-0001', { status: 'concluida' });
      const met = calcularTelemetriaOrdens('orq-pro');
      assert.equal(met.concluidas, 1);
      assert.equal(met.porTime['time-a']?.concluidas, 1);

      const radar = coletarRadarGitProjeto('orq-pro');
      const wtRadar = radar.repositorios[0].worktrees.find(w => w.branch === 'ta/1');
      assert.ok(wtRadar);
      assert.equal(wtRadar?.nivelRisco, 'COLISAO_EXTERNA');
      assert.deepEqual(wtRadar?.colisoesExternas, ['app.ts']);

      const gcSim = avaliarGcWorktrees('orq-pro', false);
      const itemEfemero = gcSim.find(i => i.worktree === 'tb-previa-123');
      const itemAtivo = gcSim.find(i => i.worktree === 'ta-feature-1');
      assert.equal(itemEfemero?.classificacao, 'EFEMERO_REMOVIVEL');
      assert.equal(itemAtivo?.classificacao, 'ATIVO_MANTER');
      assert.equal(existsSync(wtEfemero), true);

      const gcExec = avaliarGcWorktrees('orq-pro', true);
      assert.equal(gcExec.find(i => i.worktree === 'tb-previa-123')?.removido, true);
      assert.equal(existsSync(wtEfemero), false);
      assert.equal(existsSync(wtColisao), true);
    } finally {
      rmSync(wtRoot, { recursive: true, force: true });
    }
  });

  it('normaliza familia e esforco e executa calibrarEsforcoEmLote com preferencias e mural', () => {
    const info1 = extrairFamiliaEsforco('gemini-4-hydrogen-low');
    assert.equal(info1.familia, 'Hydrogen');
    assert.equal(info1.esforco, 'low');
    assert.equal(info1.curto, 'Hydrogen Low');

    const info2 = extrairFamiliaEsforco('Neon XHigh');
    assert.equal(info2.familia, 'Neon');
    assert.equal(info2.esforco, 'xhigh');
    assert.equal(info2.slug, 'gemini-4-neon-xhigh');

    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Esforco Demo', timesPadrao: 2 });
    const res = calibrarEsforcoEmLote('esforco-demo', {
      perfilId: 'balanceado',
      alteracoesNos: [
        { noId: 'orquestrador', modelo: 'Neon High' },
        { noId: 'time-a', modelo: 'Carbon High' },
      ],
      esforcoWorkers: { planejador: 'Neon High', 'dev-backend': 'Carbon High' },
      publicarNoMural: true,
    });

    assert.equal(res.atualizados.length, 2);
    assert.ok(res.mensagemMuralId);
    const estado = carregarEstadoProjeto('esforco-demo');
    assert.equal(estado.registro.nos.find(n => n.id === 'orquestrador')?.modelo, 'Neon High');
    assert.equal(estado.registro.nos.find(n => n.id === 'time-a')?.modelo, 'Carbon High');
    assert.equal(estado.preferencias?.perfilEsforcoAtivo, 'balanceado');
    assert.equal(estado.preferencias?.esforcoWorkers?.planejador, 'Neon High');
    assert.equal(estado.mural.some(m => m.id === res.mensagemMuralId), true);
  });

  it('normaliza times temporarios (temp-* / tmp-*) em registro-times.json como tipo temporario', () => {
    const fedTemp = mkdtempSync(join(tmpdir(), 'vitral-temp-fed-'));
    try {
      anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Temp Reg Demo', slug: 'temp-reg-demo', modo: 'externo' });
      writeFileSync(
        join(fedTemp, 'registro-times.json'),
        JSON.stringify({
          ultimaVersaoRegras: 'v2',
          times: [
            { id: 'time-a', nome: 'Time A', prefixoWorktree: 'ta-', status: 'ativo' },
            { id: 'temp-qa-api', nome: 'QA API Temporário', prefixoWorktree: 'tmp-qa-', status: 'em_execucao' },
          ],
        }),
        'utf8',
      );
      writeFileSync(join(fedTemp, 'ordens.json'), JSON.stringify({ ordens: [] }), 'utf8');
      writeFileSync(join(fedTemp, 'aprovacoes.json'), JSON.stringify({ aprovacoes: [] }), 'utf8');
      vincularFontesExternas('temp-reg-demo', { pastaFederacao: fedTemp });

      const estado = carregarEstadoProjeto('temp-reg-demo');
      const noTemp = estado.registro.nos.find(n => n.id === 'temp-qa-api');
      assert.ok(noTemp);
      assert.equal(noTemp.tipo, 'temporario');
      assert.equal(noTemp.temporario, true);
      assert.equal(noTemp.origemDescoberta, 'registro');
      assert.equal(noTemp.estado, 'RUNNING');
    } finally {
      rmSync(fedTemp, { recursive: true, force: true });
    }
  });

  it('extrai linksInternos (wikilinks) e tags YAML em listarDocumentosProjeto', () => {
    const docsTemp = mkdtempSync(join(tmpdir(), 'vitral-obsidian-docs-'));
    try {
      mkdirSync(join(docsTemp, '10-Projetos'), { recursive: true });
      writeFileSync(
        join(docsTemp, 'Home.md'),
        [
          '---',
          'tipo: moc',
          'tags: [moc, vitral]',
          '---',
          '# Home',
          '',
          'Conecta com [[Vitral]] e [[ADR-0001|Decisão Inicial]].',
          '```md',
          '[[NaoDeveCapturarBlocoCodigo]]',
          '```',
        ].join('\n'),
        'utf8',
      );
      writeFileSync(
        join(docsTemp, '10-Projetos', 'Vitral.md'),
        '---\ntipo: projeto\ntags:\n  - vitral\n  - react\n---\n# Vitral\n\nVolta para [[Home]].\n',
        'utf8',
      );

      anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Docs Rede Demo', slug: 'docs-rede-demo', modo: 'externo' });
      vincularFontesExternas('docs-rede-demo', { pastasDocumentos: [docsTemp] });

      const docs = listarDocumentosProjeto('docs-rede-demo');
      const home = docs.find(d => d.nome === 'Home.md');
      const vitral = docs.find(d => d.nome === 'Vitral.md');
      assert.ok(home);
      assert.ok(vitral);
      assert.deepEqual(home.linksInternos, ['Vitral', 'ADR-0001']);
      assert.deepEqual(home.tags, ['moc', 'vitral']);
      assert.deepEqual(vitral.linksInternos, ['Home']);
      assert.deepEqual(vitral.tags, ['vitral', 'react']);
    } finally {
      rmSync(docsTemp, { recursive: true, force: true });
    }
  });

  it('sincroniza nota viva do Obsidian automaticamente em mutacoes e bloqueia traversal', () => {
    const vaultTemp = mkdtempSync(join(tmpdir(), 'vitral-obsidian-sync-'));
    try {
      writeFileSync(join(vaultTemp, 'Home.md'), '# Home\n\n- [[Estado-Vivo-Sync]]\n', 'utf8');
      const anexado = anexarProjeto({
        caminhoRaiz: repoTemp,
        nome: 'Sync Demo',
        slug: 'sync-demo',
        modo: 'externo',
      });
      vincularFontesExternas('sync-demo', {
        pastasDocumentos: [vaultTemp],
        pastaObsidian: vaultTemp,
        arquivoEstadoObsidian: '10-Estado/Estado-Vivo-Sync.md',
        linksObsidian: ['Arquitetura-Base', 'Roadmap'],
      });

      const resManual = sincronizarNotaVivaObsidian('sync-demo', 'teste-manual');
      assert.equal(resManual.sincronizado, true);
      assert.ok(resManual.caminho && existsSync(resManual.caminho));
      const mdManual = readFileSync(resManual.caminho!, 'utf8');
      assert.ok(mdManual.includes('tipo: estado-vivo'));
      assert.ok(mdManual.includes('[[Home]]'));
      assert.ok(mdManual.includes('[[Arquitetura-Base]]'));
      assert.ok(mdManual.includes('[[Roadmap]]'));

      const ordem = despacharOrdem('sync-demo', {
        titulo: 'Implementar painel executivo',
        timeId: 'time-a',
        complexidade: 'alta',
      });
      const mdPosOrdem = readFileSync(resManual.caminho!, 'utf8');
      assert.ok(mdPosOrdem.includes(ordem.id));
      assert.ok(mdPosOrdem.includes('Implementar painel executivo'));

      publicarRegra('sync-demo', 'Obrigatorio validar build antes do PR');
      const mdPosRegra = readFileSync(resManual.caminho!, 'utf8');
      assert.ok(mdPosRegra.includes('v2'));
      assert.ok(mdPosRegra.includes('Obrigatorio validar build antes do PR'));

      const mTraversal = {
        ...anexado.manifesto,
        fontesExternas: {
          pastaObsidian: vaultTemp,
          arquivoEstadoObsidian: '../../fora.md',
        },
      };
      assert.equal(resolverDestinoObsidian(mTraversal), null);

      const mAbsoluto = {
        ...anexado.manifesto,
        fontesExternas: {
          pastaObsidian: vaultTemp,
          arquivoEstadoObsidian: '/tmp/fora.md',
        },
      };
      assert.equal(resolverDestinoObsidian(mAbsoluto), null);
    } finally {
      rmSync(vaultTemp, { recursive: true, force: true });
    }
  });

  it('indexa memoria SQLite FTS5 isolada por projeto, sugere conexoes e monta Context Pack', () => {
    const docsA = mkdtempSync(join(tmpdir(), 'vitral-mem-a-'));
    const docsB = mkdtempSync(join(tmpdir(), 'vitral-mem-b-'));
    try {
      writeFileSync(
        join(docsA, 'Arquitetura-Pagamentos.md'),
        '---\ntags: [pagamentos, gateway, pix]\n---\n# Arquitetura de Pagamentos\n\nIntegracao com conciliacao bancaria via Pix e webhook seguro.\n',
        'utf8',
      );
      writeFileSync(
        join(docsA, 'Contrato-Conciliacao-Pix.md'),
        '---\ntags: [pagamentos, pix, webhook]\n---\n# Contrato Conciliacao Pix\n\nPayload de liquidacao instantanea e idempotencia.\n',
        'utf8',
      );
      writeFileSync(
        join(docsB, 'Segredo-Exclusivo-Beta.md'),
        '# Beta Isolado\n\nConteudo exclusivo do projeto beta sobre telemetria.\n',
        'utf8',
      );

      anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Mem Alfa', slug: 'mem-alfa', modo: 'externo' });
      anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Mem Beta', slug: 'mem-beta', modo: 'externo' });
      vincularFontesExternas('mem-alfa', { pastasDocumentos: [docsA] });
      vincularFontesExternas('mem-beta', { pastasDocumentos: [docsB] });

      const idxA = sincronizarIndiceMemoriaProjeto('mem-alfa');
      assert.equal(idxA.totalDocumentos, 2);
      assert.equal(idxA.reindexados, 2);
      assert.equal(existsSync(obterCaminhosProjeto('mem-alfa').memoriaDb), true);

      const buscaAcentos = buscarMemoriaProjeto('mem-alfa', 'conciliacao bancaria');
      assert.equal(buscaAcentos.length, 2);
      assert.ok(buscaAcentos[0].score > 0);

      const buscaSimbolos = buscarMemoriaProjeto('mem-alfa', 'pix/webhook:idempotencia [teste]');
      assert.ok(buscaSimbolos.length >= 1);

      const buscaBeta = buscarMemoriaProjeto('mem-beta', 'conciliacao bancaria');
      assert.equal(buscaBeta.length, 0);
      assert.equal(existsSync(obterCaminhosProjeto('mem-beta').memoriaDb), true);

      const sugestoes = sugerirConexoesMemoria('mem-alfa');
      assert.equal(sugestoes.length, 1);
      assert.ok(sugestoes[0].termosComuns.includes('pagamentos'));

      const ordem = despacharOrdem('mem-alfa', {
        titulo: 'Implementar webhook Pix de conciliacao',
        timeId: 'time-a',
        repositorios: ['pagamentos-api'],
        escopo: 'Garantir idempotencia na liquidacao Pix',
      });
      const pack = montarContextPack('mem-alfa', { ordemId: ordem.id });
      assert.equal(pack.ordemId, ordem.id);
      assert.ok(pack.resumoTexto.includes(ordem.id));
      assert.ok(pack.resumoTexto.includes('Contrato Conciliacao Pix'));
      assert.ok(pack.tokensEstimados > 0);
    } finally {
      rmSync(docsA, { recursive: true, force: true });
      rmSync(docsB, { recursive: true, force: true });
    }
  });

  it('calcula FinOps, gera spans OTel GenAI e reconstroi eventos de Replay Time-Travel', () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'FinOps Demo', slug: 'finops-demo', modo: 'externo' });
    registrarNo('finops-demo', {
      id: 'time-a',
      nome: 'Time A',
      modelo: 'Neon High',
      tokens: {
        entradaTotal: 1_000_000,
        saidaTotal: 100_000,
        cacheLeituraTotal: 2_000_000,
        turnosTotal: 12,
        entradaHoje: 100_000,
        saidaHoje: 10_000,
        cacheLeituraHoje: 200_000,
        turnosHoje: 2,
        taxaCachePct: 67,
      },
    });
    const ord = despacharOrdem('finops-demo', { titulo: 'Entrega com FinOps', timeId: 'time-a' });
    registrarTelemetriaOrdem('finops-demo', {
      ordemId: ord.id,
      noId: 'time-a',
      modelo: 'Neon High',
      tokensEntrada: 200_000,
      tokensSaida: 50_000,
      tokensCache: 500_000,
      duracaoMs: 180_000,
      rodadasReview: 3,
    });

    const custoSample = estimarCustoTokensUsd('Hydrogen Low', 1_000_000, 1_000_000, 1_000_000);
    assert.ok(custoSample.custoUsd > 0);
    assert.ok(custoSample.economiaCacheUsd > 0);

    const rel = gerarRelatorioFinOps('finops-demo');
    assert.ok(rel.custoTotalEstimadoUsd > 0);
    assert.ok(rel.economiaCacheEstimadaUsd > 0);
    assert.ok(rel.spansOtel.length >= 2);
    assert.ok(rel.recomendacoes.some(r => r.includes('rodadas de revisão')));

    const otlp = exportarOtlpFinOps(rel);
    assert.equal(otlp.resourceSpans.length, 1);

    const eventos = listarEventosReplay('finops-demo');
    assert.ok(eventos.length >= 1);
    assert.ok(eventos.some(e => e.alvo === ord.id));
  });

  it('persiste ehCore no manifesto e no indice mantendo projeto Core na primeira posicao', () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Satelite Um', slug: 'satelite-um', modo: 'externo' });

    const dirCore = mkdtempSync(join(tmpdir(), 'vitral-core-proj-'));
    try {
      const resCore = anexarProjeto({
        caminhoRaiz: dirCore,
        nome: 'Nucleo Central',
        slug: 'nucleo-central',
        modo: 'externo',
        ehCore: true,
      });

      assert.equal(resCore.manifesto.projeto.ehCore, true);
      assert.equal(resCore.entrada.ehCore, true);

      const estadoCore = carregarEstadoProjeto('nucleo-central');
      assert.equal(estadoCore.manifesto.projeto.ehCore, true);

      const indice = lerIndiceProjetos();
      assert.equal(indice.projetos[0]?.slug, 'nucleo-central');
      assert.equal(indice.projetos[0]?.ehCore, true);
      assert.equal(indice.projetos[1]?.slug, 'satelite-um');
    } finally {
      rmSync(dirCore, { recursive: true, force: true });
    }
  });

  it('propaga regras e diretrizes somente do Core para satelites mantendo isolamento entre projetos', () => {
    const dirSat1 = mkdtempSync(join(tmpdir(), 'vitral-sat1-'));
    const dirSat2 = mkdtempSync(join(tmpdir(), 'vitral-sat2-'));
    const dirCore = mkdtempSync(join(tmpdir(), 'vitral-core-'));
    try {
      anexarProjeto({ caminhoRaiz: dirSat1, nome: 'Satelite Alfa', slug: 'sat-alfa', modo: 'externo' });
      anexarProjeto({ caminhoRaiz: dirSat2, nome: 'Satelite Beta', slug: 'sat-beta', modo: 'externo' });
      anexarProjeto({
        caminhoRaiz: dirCore,
        nome: 'Core Central',
        slug: 'core-central',
        modo: 'externo',
        ehCore: true,
      });

      const res = propagarDoCoreParaProjetos('core-central', {
        assunto: 'Exigir revisao independente antes do merge',
        publicarRegra: true,
      });

      assert.equal(res.totalDestinos, 2);
      assert.equal(res.publicarRegra, true);

      const estAlfa = carregarEstadoProjeto('sat-alfa');
      const estBeta = carregarEstadoProjeto('sat-beta');
      const estCore = carregarEstadoProjeto('core-central');

      assert.equal(estAlfa.registro.ultimaVersaoRegras, 'v2');
      assert.equal(estBeta.registro.ultimaVersaoRegras, 'v2');
      assert.ok(estAlfa.mural.some(m => m.de === 'core:core-central' && m.assunto.includes('Exigir revisao')));
      assert.ok(estBeta.mural.some(m => m.de === 'core:core-central' && m.assunto.includes('Exigir revisao')));

      assert.ok(estCore.mural.some(m => m.para === 'satelites' && m.assunto.includes('[Core -> 2 projeto(s)]')));
      assert.equal(JSON.stringify(estCore.mural).includes('sat-alfa'), false);
      assert.equal(JSON.stringify(estCore.mural).includes('sat-beta'), false);
      assert.equal(JSON.stringify(estAlfa.mural).includes('sat-beta'), false);
      assert.equal(JSON.stringify(estBeta.mural).includes('sat-alfa'), false);

      assert.throws(
        () =>
          propagarDoCoreParaProjetos('sat-alfa', {
            assunto: 'Tentativa direta entre satelites',
          }),
        /ERRO_ISOLAMENTO_PROJETOS/,
      );
    } finally {
      rmSync(dirSat1, { recursive: true, force: true });
      rmSync(dirSat2, { recursive: true, force: true });
      rmSync(dirCore, { recursive: true, force: true });
    }
  });

  it('consolida APRs, FinOps e rastreio de sync de propagacoes no painel do Core', () => {
    const dirSat1 = mkdtempSync(join(tmpdir(), 'vitral-painel-sat1-'));
    const dirSat2 = mkdtempSync(join(tmpdir(), 'vitral-painel-sat2-'));
    const dirCore = mkdtempSync(join(tmpdir(), 'vitral-painel-core-'));
    try {
      anexarProjeto({ caminhoRaiz: dirSat1, nome: 'Satelite Alfa', slug: 'sat-alfa', modo: 'externo' });
      anexarProjeto({ caminhoRaiz: dirSat2, nome: 'Satelite Beta', slug: 'sat-beta', modo: 'externo' });
      anexarProjeto({
        caminhoRaiz: dirCore,
        nome: 'Core Central',
        slug: 'core-central',
        modo: 'externo',
        ehCore: true,
      });

      pedirAprovacao('sat-alfa', {
        de: 'time-a',
        titulo: 'Liberar release inicial',
        tipo: 'RELEASE',
      });

      const prop = propagarDoCoreParaProjetos('core-central', {
        assunto: 'Exigir build limpo antes do PR',
        publicarRegra: true,
      });
      assert.equal(prop.propagacaoId, 'PROP-0001');
      assert.equal(listarPropagacoesCore('core-central').length, 1);

      const antes = gerarPainelCoreConsolidado('core-central');
      assert.equal(antes.totais.totalProjetos, 3);
      assert.equal(antes.totais.totalSatelites, 2);
      assert.equal(antes.aprsPendentes.length, 1);
      assert.equal(antes.aprsPendentes[0]?.projetoSlug, 'sat-alfa');
      assert.equal(antes.propagacoes.length, 1);
      assert.equal(antes.propagacoes[0]?.id, 'PROP-0001');
      assert.equal(antes.propagacoes[0]?.destinosSincronizados, 0);

      confirmarSyncRegra('sat-alfa', 'todos');
      const depois = gerarPainelCoreConsolidado('core-central');
      assert.equal(depois.propagacoes[0]?.destinosSincronizados, 1);
      const entregaAlfa = depois.propagacoes[0]?.entregas.find(e => e.slug === 'sat-alfa');
      assert.equal(entregaAlfa?.sincronizado, true);
    } finally {
      rmSync(dirSat1, { recursive: true, force: true });
      rmSync(dirSat2, { recursive: true, force: true });
      rmSync(dirCore, { recursive: true, force: true });
    }
  });

  it('verifica regras calculando hash estavel, detectando cabecalhos vN duplicados e deriva de nos', () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Regras Demo', slug: 'regras-demo', timesPadrao: 1 });
    const relInicial = verificarRegras('regras-demo');
    assert.equal(relInicial.ok, true);
    assert.equal(relInicial.hashRegrasVigente.length, 12);
    assert.deepEqual(relInicial.duplicados, []);
    assert.deepEqual(relInicial.nosDesincronizados, []);

    const relRepetido = verificarRegras('regras-demo');
    assert.equal(relRepetido.hashRegrasVigente, relInicial.hashRegrasVigente);

    publicarRegra('regras-demo', 'Validar cobertura antes do merge', 'orquestrador');
    const relDrift = verificarRegras('regras-demo');
    assert.equal(relDrift.ok, false);
    assert.notEqual(relDrift.hashRegrasVigente, relInicial.hashRegrasVigente);
    assert.equal(relDrift.nosDesincronizados.some(n => n.id === 'time-a'), true);
    assert.equal(relDrift.alertas.some(a => a.includes('SYNC_ATRASADO')), true);

    confirmarSyncRegra('regras-demo', 'todos');
    const relSincronizado = verificarRegras('regras-demo');
    assert.equal(relSincronizado.ok, true);
    assert.equal(relSincronizado.nosDesincronizados.length, 0);

    const caminhoChangelog = obterCaminhosProjeto('regras-demo').regrasChangelog;
    const atual = readFileSync(caminhoChangelog, 'utf8');
    writeFileSync(
      caminhoChangelog,
      `${atual}\n## v2 — 2026-12-28 (Autor: orquestrador)\n- **Resumo:** Entrada duplicada.\n`,
      'utf8',
    );
    const relDup = verificarRegras('regras-demo');
    assert.equal(relDup.ok, false);
    assert.deepEqual(relDup.duplicados, ['v2']);
    assert.equal(relDup.alertas.some(a => a.includes('CABECALHO_DUPLICADO')), true);
  });

  it('audita contexto contra limiares de 250k nucleo ocioso, 350k orquestrador e 450k time com Swarm', () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'Ctx Demo', slug: 'ctx-demo', timesPadrao: 2 });
    const nucleoId = carregarEstadoProjeto('ctx-demo').registro.nos.find(n => n.tipo === 'nucleo')!.id;

    registrarNo('ctx-demo', {
      id: 'orquestrador',
      nome: 'Orquestrador',
      tipo: 'orquestrador',
      estado: 'IDLE',
      tokens: {
        entradaTotal: 340_000,
        saidaTotal: 20_000,
        cacheLeituraTotal: 0,
        turnosTotal: 10,
        entradaHoje: 0,
        saidaHoje: 0,
        cacheLeituraHoje: 0,
        turnosHoje: 0,
        taxaCachePct: 0,
      },
    });
    registrarNo('ctx-demo', {
      id: nucleoId,
      nome: 'Guia',
      tipo: 'nucleo',
      estado: 'IDLE',
      tokens: {
        entradaTotal: 255_000,
        saidaTotal: 5_000,
        cacheLeituraTotal: 0,
        turnosTotal: 8,
        entradaHoje: 0,
        saidaHoje: 0,
        cacheLeituraHoje: 0,
        turnosHoje: 0,
        taxaCachePct: 0,
      },
    });
    registrarNo('ctx-demo', {
      id: 'time-a',
      nome: 'Time A',
      tipo: 'time',
      estado: 'IDLE',
      swarmId: 'sw-1',
      tokens: {
        entradaTotal: 440_000,
        saidaTotal: 20_000,
        cacheLeituraTotal: 0,
        turnosTotal: 14,
        entradaHoje: 0,
        saidaHoje: 0,
        cacheLeituraHoje: 0,
        turnosHoje: 0,
        taxaCachePct: 0,
      },
    });
    registrarNo('ctx-demo', {
      id: 'time-b',
      nome: 'Time B',
      tipo: 'time',
      estado: 'IDLE',
      swarmId: 'sw-2',
      tokens: {
        entradaTotal: 100_000,
        saidaTotal: 10_000,
        cacheLeituraTotal: 0,
        turnosTotal: 3,
        entradaHoje: 0,
        saidaHoje: 0,
        cacheLeituraHoje: 0,
        turnosHoje: 0,
        taxaCachePct: 0,
      },
    });

    const rel = auditarContexto('ctx-demo');
    assert.equal(rel.totalAlertas, 3);
    assert.equal(rel.nos.find(n => n.id === nucleoId)?.recomendacao, 'rotacionar');
    assert.equal(rel.nos.find(n => n.id === 'orquestrador')?.recomendacao, 'sugerir-compact');
    assert.equal(rel.nos.find(n => n.id === 'time-a')?.recomendacao, 'sugerir-compact');
    assert.equal(rel.nos.find(n => n.id === 'time-a')?.comSwarm, true);
    assert.equal(rel.nos.find(n => n.id === 'time-b')?.recomendacao, 'ok');
  });

  it('controla consultas P2P com limite de 1 turno para nucleo, 2 turnos entre times e bloqueio de escopo/APR', () => {
    anexarProjeto({ caminhoRaiz: repoTemp, nome: 'P2P Demo', slug: 'p2p-demo', timesPadrao: 2 });

    const cNuc = consultarPar({
      slug: 'p2p-demo',
      de: 'time-a',
      para: 'nuc-guia-de-arquitetura',
      tipoDestino: 'nucleo',
      assunto: 'Formato do contrato HTTP',
      mensagem: 'Qual o status retornado para campo ausente?',
      threadId: 'thr-nuc-1',
    });
    assert.equal(cNuc.turnoAtual, 1);
    assert.equal(cNuc.maxTurnos, 1);

    assert.throws(
      () =>
        consultarPar({
          slug: 'p2p-demo',
          de: 'time-a',
          para: 'nuc-guia-de-arquitetura',
          tipoDestino: 'nucleo',
          assunto: 'Segunda pergunta',
          mensagem: 'Pode detalhar mais um caso?',
          threadId: 'thr-nuc-1',
        }),
      /P2P_LIMITE_TURNOS/,
    );

    const t1 = consultarPar({
      slug: 'p2p-demo',
      de: 'time-a',
      para: 'time-b',
      tipoDestino: 'time',
      assunto: 'Duvida de payload',
      mensagem: 'O campo status segue camelCase?',
      threadId: 'thr-time-1',
    });
    const t2 = consultarPar({
      slug: 'p2p-demo',
      de: 'time-b',
      para: 'time-a',
      tipoDestino: 'time',
      assunto: 'Duvida de payload',
      mensagem: 'Sim, camelCase em todas as respostas.',
      threadId: 'thr-time-1',
    });
    assert.equal(t1.turnoAtual, 1);
    assert.equal(t2.turnoAtual, 2);
    assert.equal(t2.maxTurnos, 2);

    assert.throws(
      () =>
        consultarPar({
          slug: 'p2p-demo',
          de: 'time-a',
          para: 'time-b',
          tipoDestino: 'time',
          assunto: 'Terceiro turno',
          mensagem: 'E quanto ao paginador?',
          threadId: 'thr-time-1',
        }),
      /P2P_LIMITE_TURNOS/,
    );

    assert.throws(
      () =>
        consultarPar({
          slug: 'p2p-demo',
          de: 'time-a',
          para: 'time-b',
          tipoDestino: 'time',
          assunto: 'Ajuste direto',
          mensagem: 'Vamos alterar o escopo e aprovar a APR-0001 agora.',
        }),
      /P2P_ESCOPO_BLOQUEADO/,
    );

    const eventosPath = join(obterCaminhosProjeto('p2p-demo').raizEstado, 'eventos.jsonl');
    const linhas = readFileSync(eventosPath, 'utf8')
      .trim()
      .split('\n')
      .map(l => JSON.parse(l) as { tipo: string; metadados?: { threadId?: string; turnoAtual?: number } });
    assert.equal(linhas.filter(l => l.tipo === 'CONSULTA_P2P').length, 3);
    assert.equal(linhas.some(l => l.metadados?.threadId === 'thr-nuc-1' && l.metadados?.turnoAtual === 1), true);
    assert.equal(lerInboxTransporte('p2p-demo', 'nuc-guia-de-arquitetura').length, 1);
    assert.equal(carregarEstadoProjeto('p2p-demo').mural.length, 3);
  });
});
