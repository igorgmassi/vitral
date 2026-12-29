import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  alternarFavoritoProjeto,
  alternarOrdemRevisada,
  anexarProjeto,
  buscarMemoriaProjeto,
  calibrarEsforcoEmLote,
  calibrarModeloNo,
  carregarEstadoProjeto,
  carregarManifestoProjeto,
  coletarRadarGitProjetoAsync,
  confirmarSyncRegraDetalhado,
  consultarDetalhesConversaViva,
  definirProjetoAtivo,
  detectarProjeto,
  enviarMensagemMural,
  exportarOtlpFinOps,
  extrairFamiliaEsforco,
  formatarNomeModeloCurto,
  gerarPainelCoreConsolidado,
  gerarRelatorioFinOps,
  lerConfiguracaoGlobal,
  lerDiffGitSeguroAsync,
  lerDocumentoSeguro,
  lerMarkdownOrdem,
  lerTelemetriaTranscriptConversa,
  listarDocumentosProjeto,
  listarEventosReplay,
  listarProjetosAnexados,
  montarContextPack,
  propagarDoCoreParaProjetos,
  publicarRegra,
  responderAprovacao,
  sanitizarTexto,
  sincronizarIndiceMemoriaProjeto,
  sincronizarNotaVivaObsidian,
  sugerirConexoesMemoria,
  vincularFontesExternas,
  type DocumentoItem,
  type FavoritoProjeto,
  type ModoManifesto,
  type NoEquipe,
  type NoGrafoConhecimento,
  type PoliticaAutonomia,
  type PreferenciasOperador,
  type RadarGitProjeto,
  type StatusAprovacao,
  type SwarmEnxame,
  type TipoAdaptadorBoard,
  type TipoMensagemMural,
} from '@vitral/core';
import { detectarIpTailscale, ehOrigemTailscale, validarAcessoMutacaoRemota } from './auth-dispositivo.js';
import { resolverArquivoEvidenciaSeguro } from './evidencias.js';
import {
  ErroComandoMobile,
  despacharOrdemComandoMobile,
  executarComandoMobile,
  obterStatusComandoMobile,
  type PayloadComandoMobile,
  type PayloadDespachoOrdemMobile,
} from './comando-mobile.js';
import { descobrirAmbienteClaude } from './claude-watcher.js';
import { descobrirConversasTemporarias } from './conversas-temporarias.js';
import { descobrirSubagentesPorPai } from './subagentes.js';
import {
  enviarAlertaPush,
  obterConfigPushPublica,
  registrarSubscricaoPush,
  salvarConfigPush,
} from './notificacoes-push.js';
import { descobrirSwarmsAtivos } from './swarm-watcher.js';
import {
  capturarPainelTmux,
  criarSessaoTmux,
  encerrarSessaoTmux,
  enviarParaTmux,
  listarSessoesTmux,
  verificarTmuxDisponivel,
} from './terminal-tmux.js';

export interface OpcoesServidorSidecar {
  porta?: number;
  uiDistDir?: string;
  brainDirs?: string[];
  claudeDir?: string;
  conversationsDbPath?: string;
  authPath?: string;
  notificacoesPath?: string;
  abrirNavegador?: boolean;
  permitirFallbackPorta?: boolean;
  bindTailscale?: boolean;
}

export interface InstanciaSidecar {
  servidor: Server;
  servidorTailscale?: Server;
  porta: number;
  endereco: string;
  urlTailscaleDireta?: string;
  jaEmExecucao?: boolean;
  fechar: () => Promise<void>;
}

const MIME_ESTATICOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
};

function localizarUiDistPadrao(): string {
  const pastaAtual = dirname(fileURLToPath(import.meta.url));
  const candidatos = [
    resolve(pastaAtual, '../ui-dist'),
    resolve(pastaAtual, '../../../ui/dist'),
  ];
  for (const c of candidatos) {
    if (existsSync(join(c, 'index.html'))) return c;
  }
  return candidatos[0];
}

function obterPreloadPath(): string {
  const candidatos = [
    join(homedir(), '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk', 'preload.js'),
    join(homedir(), '.gemini', 'config', 'node_modules', 'sidecar_sdk', 'preload.js'),
  ];
  for (const c of candidatos) {
    if (existsSync(c)) return c;
  }
  return candidatos[0];
}

function validarTokenMutacao(req: IncomingMessage, urlObj: URL): boolean {
  const esperado = process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN?.trim();
  if (!esperado) return true;
  const headerToken = String(req.headers['x-sidecar-token'] ?? '').trim();
  const queryToken = String(urlObj.searchParams.get('token') ?? '').trim();
  if (headerToken === esperado || queryToken === esperado) return true;
  const referer = String(req.headers.referer ?? '').trim();
  if (referer) {
    try {
      const refToken = new URL(referer).searchParams.get('token') ?? '';
      if (refToken === esperado) return true;
    } catch {
    }
  }
  return false;
}

function lerCorpoJson<T>(req: IncomingMessage): Promise<T> {
  return new Promise((aceitar, recusar) => {
    let corpo = '';
    req.on('data', chunk => {
      corpo += chunk;
      if (corpo.length > 1_048_576) {
        recusar(new Error('Payload excedeu limite de 1MB'));
      }
    });
    req.on('end', () => {
      try {
        aceitar(corpo ? (JSON.parse(corpo) as T) : ({} as T));
      } catch {
        recusar(new Error('JSON inválido'));
      }
    });
    req.on('error', recusar);
  });
}

function ehOrigemLocalPermitida(origem: string, portaPermitida?: number): boolean {
  if (ehOrigemTailscale(origem, portaPermitida)) return true;
  try {
    const u = new URL(origem);
    if (u.protocol === 'vscode-webview:' || u.protocol === 'sidecar:') {
      return true;
    }
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return (
        u.hostname === '127.0.0.1' ||
        u.hostname === 'localhost' ||
        u.hostname === '::1' ||
        u.hostname === '[::1]'
      );
    }
    return false;
  } catch {
    return false;
  }
}

function obterHeadersCors(req: IncomingMessage, portaPermitida?: number): Record<string, string> {
  const origem = String(req.headers.origin ?? '').trim();
  if (origem && ehOrigemLocalPermitida(origem, portaPermitida)) {
    return {
      'access-control-allow-origin': origem,
      vary: 'Origin',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type, x-sidecar-token, x-vitral-device-token, authorization',
    };
  }
  return { vary: 'Origin' };
}

function responderJsonBase(
  res: ServerResponse,
  status: number,
  payload: unknown,
  corsHeaders: Record<string, string>,
): void {
  res.writeHead(status, {
    ...corsHeaders,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function abrirNoNavegador(url: string): void {
  const cmd =
    process.platform === 'win32'
      ? ['cmd', '/c', 'start', '', url]
      : process.platform === 'darwin'
        ? ['open', url]
        : ['xdg-open', url];
  try {
    const proc = spawn(cmd[0], cmd.slice(1), { detached: true, stdio: 'ignore', windowsHide: true });
    proc.unref();
  } catch {
  }
}

export async function iniciarServidorSidecar(opcoes: OpcoesServidorSidecar = {}): Promise<InstanciaSidecar> {
  const cfg = lerConfiguracaoGlobal();
  const portaEnvAntigravity = Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT);
  const temPortaAntigravity = Number.isInteger(portaEnvAntigravity) && portaEnvAntigravity > 0;
  const portaInicial =
    opcoes.porta !== undefined
      ? opcoes.porta
      : temPortaAntigravity
        ? portaEnvAntigravity
        : Number(process.env.VITRAL_PORT) || cfg.portaSidecar;
  const permitirFallback =
    opcoes.porta !== undefined || !temPortaAntigravity ? Boolean(opcoes.permitirFallbackPorta) : false;
function escolherTimestampMaisRecente(...valores: Array<string | undefined>): string {
  let melhorMs = -1;
  let melhorRaw = '';
  for (const v of valores) {
    if (!v) continue;
    const ms = Date.parse(v);
    if (!Number.isNaN(ms) && ms > melhorMs) {
      melhorMs = ms;
      melhorRaw = v;
    } else if (!melhorRaw) {
      melhorRaw = v;
    }
  }
  return melhorRaw;
}

  const uiDistDir = opcoes.uiDistDir ?? localizarUiDistPadrao();
  const clientesSse = new Set<ServerResponse>();
  let projetoSelecionadoSse: string | null = null;
  type SnapshotGerado = Awaited<ReturnType<typeof construirSnapshotAsync>>;
  let cacheSnapshot: { chave: string; valor: SnapshotGerado; criadoEmMs: number } | null = null;
  const promessasEmVoo = new Map<string, Promise<SnapshotGerado>>();
  const cacheGit = new Map<string, { valor: RadarGitProjeto; criadoEmMs: number }>();
  const cacheGrafoDocs = new Map<string, { valor: NoGrafoConhecimento[]; criadoEmMs: number }>();

  function obterGrafoConhecimentoLeve(slugAlvo: string): NoGrafoConhecimento[] {
    const agora = Date.now();
    const cached = cacheGrafoDocs.get(slugAlvo);
    if (cached && agora - cached.criadoEmMs < 5000) {
      return cached.valor;
    }
    try {
      const todos = listarDocumentosProjeto(slugAlvo).filter((d: DocumentoItem) => d.extensao === '.md');
      const ordenados = [...todos].sort((a, b) => {
        const score = (x: DocumentoItem) =>
          (x.linksInternos?.length ?? 0) * 10 +
          (/^(home|readme|estado-vivo)/i.test(x.nome) ? 25 : 0);
        return score(b) - score(a);
      });
      const selecionados: NoGrafoConhecimento[] = ordenados.slice(0, 120).map(d => ({
        id: d.id,
        origemIdx: d.origemIdx,
        caminhoRelativo: d.caminhoRelativo,
        titulo: d.titulo,
        categoria: d.categoria,
        linksInternos: d.linksInternos ?? [],
        tags: d.tags ?? [],
      }));
      cacheGrafoDocs.set(slugAlvo, { valor: selecionados, criadoEmMs: agora });
      return selecionados;
    } catch {
      return [];
    }
  }

  type InfoConversa = {
    live: Awaited<ReturnType<typeof consultarDetalhesConversaViva>>;
    tel: ReturnType<typeof lerTelemetriaTranscriptConversa>;
  };

  async function enriquecerNosProjeto(
    projetoSlug: string | null,
    nos: NoEquipe[],
    swarms: SwarmEnxame[],
    cacheConversas: Map<string, Promise<InfoConversa>>,
  ): Promise<NoEquipe[]> {
    const consultarComCache = (cid: string): Promise<InfoConversa> => {
      const existente = cacheConversas.get(cid);
      if (existente) return existente;
      const prom = Promise.all([
        consultarDetalhesConversaViva(cid),
        Promise.resolve(lerTelemetriaTranscriptConversa(cid, opcoes.brainDirs)),
      ]).then(([live, tel]) => ({ live, tel }));
      cacheConversas.set(cid, prom);
      return prom;
    };

    return Promise.all(
      nos.map(async no => {
        const cid = no.conversationId?.trim();
        const sw = swarms.find(
          s =>
            (no.swarmId && s.id === no.swarmId) ||
            (cid && s.id === cid) ||
            (!cid && s.projetoSlug === projetoSlug && s.timeIdVinculado === no.id),
        );
        const workersAtivos = sw ? sw.workers.filter(w => w.estado === 'working') : [];

        if (no.origemDescoberta === 'claude-code') {
          if (workersAtivos.length > 0) {
            const w = workersAtivos[0];
            return {
              ...no,
              estado: 'RUNNING' as const,
              fonteEstadoVivo: 'swarm' as const,
              atividadeAtual: `Team: @${w.id}${w.foco ? ` — ${w.foco}` : ''}`,
              ultimaAtividade: escolherTimestampMaisRecente(no.ultimaAtividade, sw?.atualizadoEm),
            };
          }
          return no;
        }

        if (!cid) {
          const cfgBruto = no.modelo?.trim() && no.modelo.trim() !== '-' ? no.modelo.trim() : '';
          const modeloFinal = cfgBruto ? formatarNomeModeloCurto(cfgBruto) : '-';
          const infoEsforco = extrairFamiliaEsforco(modeloFinal);
          if (workersAtivos.length > 0) {
            const w = workersAtivos[0];
            return {
              ...no,
              modelo: modeloFinal,
              ...(infoEsforco.esforco ? { esforco: infoEsforco.esforco } : {}),
              estado: 'RUNNING' as const,
              fonteEstadoVivo: 'swarm' as const,
              atividadeAtual: `Swarm: @${w.id}${w.foco ? ` — ${w.foco}` : ''}`,
              ultimaAtividade: escolherTimestampMaisRecente(no.ultimaAtividade, sw?.atualizadoEm),
            };
          }
          return {
            ...no,
            modelo: modeloFinal,
            ...(infoEsforco.esforco ? { esforco: infoEsforco.esforco } : {}),
            fonteEstadoVivo: 'registro' as const,
            atividadeAtual: no.resumo,
          };
        }

        const { live, tel } = await consultarComCache(cid);

        let estadoReal = no.estado;
        let fonteEstadoVivo: 'conversa' | 'swarm' | 'transcript' | 'registro' = 'registro';

        if (live.runState === 'RUNNING') {
          estadoReal = 'RUNNING';
          fonteEstadoVivo = 'conversa';
        } else if (workersAtivos.length > 0) {
          estadoReal = 'RUNNING';
          fonteEstadoVivo = 'swarm';
        } else if (live.runState === 'IDLE') {
          estadoReal = no.estado === 'BLOCKED' ? 'BLOCKED' : 'IDLE';
          fonteEstadoVivo = 'conversa';
        } else if (tel?.ativoRecentemente) {
          estadoReal = 'RUNNING';
          fonteEstadoVivo = 'transcript';
        }

        const atividadeAtual =
          workersAtivos.length > 0
            ? `Swarm: @${workersAtivos[0].id}${workersAtivos[0].foco ? ` — ${workersAtivos[0].foco}` : ''}`
            : tel?.atividadeAtual || no.resumo;

        const cfgBruto = no.modelo?.trim() && no.modelo.trim() !== '-' ? no.modelo.trim() : '';
        const modeloConfigurado = cfgBruto ? formatarNomeModeloCurto(cfgBruto) : '';
        const modeloDetectado = tel?.modelo ? formatarNomeModeloCurto(tel.modelo) : '';
        const modeloFinal = modeloConfigurado || modeloDetectado || '-';
        const divergenciaModelo = Boolean(
          modeloConfigurado &&
            modeloDetectado &&
            extrairFamiliaEsforco(modeloConfigurado).curto.toLowerCase() !==
              extrairFamiliaEsforco(modeloDetectado).curto.toLowerCase(),
        );
        const infoEsforco = extrairFamiliaEsforco(modeloFinal);

        return {
          ...no,
          estado: estadoReal,
          modelo: modeloFinal,
          ...(modeloDetectado ? { modeloDetectado } : {}),
          ...(infoEsforco.esforco ? { esforco: infoEsforco.esforco } : {}),
          ...(divergenciaModelo ? { divergenciaModelo: true } : {}),
          ultimaAtividade: escolherTimestampMaisRecente(
            no.ultimaAtividade,
            live.updateTime,
            tel?.ultimaAtividade,
            sw?.atualizadoEm,
          ),
          ...(live.title ? { tituloConversa: live.title } : {}),
          ...(atividadeAtual ? { atividadeAtual } : {}),
          ...(tel?.tokens ? { tokens: tel.tokens } : {}),
          ...(tel?.ultimosPassos ? { ultimosPassos: tel.ultimosPassos } : {}),
          fonteEstadoVivo,
        };
      }),
    );
  }

  async function construirSnapshotAsync(slugSolicitado?: string | null) {
    const indice = listarProjetosAnexados();
    const slug = slugSolicitado || projetoSelecionadoSse || indice.projetoAtivo || indice.projetos[0]?.slug || null;

    const estadosCarregados = (
      await Promise.all(
        indice.projetos.map(async p => {
          try {
            return { slug: p.slug, estado: carregarEstadoProjeto(p.slug) };
          } catch {
            return null;
          }
        }),
      )
    ).filter((x): x is { slug: string; estado: ReturnType<typeof carregarEstadoProjeto> } => Boolean(x));

    let estado = slug ? estadosCarregados.find(x => x.slug === slug)?.estado ?? null : null;
    if (slug && !estado) {
      try {
        estado = carregarEstadoProjeto(slug);
      } catch {
        estado = null;
      }
    }

    const projetosParaDescoberta = estadosCarregados.map(item => ({
      slug: item.slug,
      nosFixos: item.estado.registro.nos,
      caminhosRepos: item.estado.manifesto.repositorios.map(r => r.caminho),
      versaoRegras: item.estado.registro.ultimaVersaoRegras,
    }));
    if (estado && slug && !estadosCarregados.some(x => x.slug === slug)) {
      projetosParaDescoberta.push({
        slug,
        nosFixos: estado.registro.nos,
        caminhosRepos: estado.manifesto.repositorios.map(r => r.caminho),
        versaoRegras: estado.registro.ultimaVersaoRegras,
      });
    }

    const temporariasPorProjeto = descobrirConversasTemporarias({
      projetos: projetosParaDescoberta,
      dbPath: opcoes.conversationsDbPath,
    });

    const raizPorSlug = new Map(indice.projetos.map(p => [p.slug, p.caminhoRaiz]));
    const claudeRes = descobrirAmbienteClaude({
      projetos: projetosParaDescoberta.map(p => ({
        slug: p.slug,
        caminhoRaiz: raizPorSlug.get(p.slug),
        caminhosRepos: p.caminhosRepos,
        versaoRegras: p.versaoRegras,
      })),
      claudeDir: opcoes.claudeDir,
    });

    const mesclarNosDescobertos = (
      projetoSlug: string | null,
      est: ReturnType<typeof carregarEstadoProjeto>,
      extras: NoEquipe[],
    ) => {
      if (!projetoSlug || extras.length === 0) return;
      const cidsExistentes = new Set(est.registro.nos.map(n => n.conversationId?.trim()).filter(Boolean));
      const idsExistentes = new Set(est.registro.nos.map(n => n.id));
      for (const tempNo of extras) {
        if (tempNo.conversationId && cidsExistentes.has(tempNo.conversationId)) continue;
        if (idsExistentes.has(tempNo.id)) continue;
        est.registro.nos.push(tempNo);
        if (tempNo.conversationId) cidsExistentes.add(tempNo.conversationId);
        idsExistentes.add(tempNo.id);
      }
    };

    for (const item of estadosCarregados) {
      mesclarNosDescobertos(item.slug, item.estado, temporariasPorProjeto.get(item.slug) ?? []);
      mesclarNosDescobertos(item.slug, item.estado, claudeRes.sessoesPorProjeto.get(item.slug) ?? []);
    }
    if (estado && slug && !estadosCarregados.some(x => x.slug === slug)) {
      mesclarNosDescobertos(slug, estado, temporariasPorProjeto.get(slug) ?? []);
      mesclarNosDescobertos(slug, estado, claudeRes.sessoesPorProjeto.get(slug) ?? []);
    }

    const vinculos = new Map<string, { projetoSlug?: string | null; timeId: string; ordemId: string | null }>();
    for (const item of estadosCarregados) {
      for (const no of item.estado.registro.nos) {
        if (no.conversationId && !vinculos.has(no.conversationId)) {
          vinculos.set(no.conversationId, { projetoSlug: item.slug, timeId: no.id, ordemId: no.ordemAtual });
        }
      }
    }
    if (estado) {
      for (const no of estado.registro.nos) {
        if (no.conversationId && !vinculos.has(no.conversationId)) {
          vinculos.set(no.conversationId, { projetoSlug: slug, timeId: no.id, ordemId: no.ordemAtual });
        }
      }
    }

    const swarmsAntigravity = descobrirSwarmsAtivos({
      brainDirs: opcoes.brainDirs,
      vinculosPorConvId: vinculos,
    });
    const idsSwarmsVistos = new Set(swarmsAntigravity.map(s => s.id));
    const swarmsTodos: SwarmEnxame[] = [...swarmsAntigravity];
    for (const swClaude of claudeRes.swarms) {
      if (idsSwarmsVistos.has(swClaude.id)) continue;
      idsSwarmsVistos.add(swClaude.id);
      swarmsTodos.push(swClaude);
    }

    const cacheConversas = new Map<string, Promise<InfoConversa>>();
    await Promise.all(
      estadosCarregados.map(async item => {
        item.estado.registro.nos = await enriquecerNosProjeto(
          item.slug,
          item.estado.registro.nos,
          swarmsTodos,
          cacheConversas,
        );
      }),
    );

    if (estado && !estadosCarregados.some(x => x.slug === slug)) {
      estado.registro.nos = await enriquecerNosProjeto(slug, estado.registro.nos, swarmsTodos, cacheConversas);
    }

    const parentIdsSet = new Set<string>();
    for (const item of estadosCarregados) {
      for (const no of item.estado.registro.nos) {
        if (no.origemDescoberta === 'claude-code') continue;
        const cid = no.conversationId?.trim();
        if (cid) parentIdsSet.add(cid);
      }
    }
    if (estado && !estadosCarregados.some(x => x.slug === slug)) {
      for (const no of estado.registro.nos) {
        if (no.origemDescoberta === 'claude-code') continue;
        const cid = no.conversationId?.trim();
        if (cid) parentIdsSet.add(cid);
      }
    }

    const subagentesPorPai = descobrirSubagentesPorPai({
      parentIds: Array.from(parentIdsSet),
      dbPath: opcoes.conversationsDbPath,
      brainDirs: opcoes.brainDirs,
    });

    const anexarSubagentes = (nos: NoEquipe[]): NoEquipe[] =>
      nos.map(no => {
        const cid = no.conversationId?.trim();
        if (!cid) return no;
        const existentes = no.subagentes ?? [];
        const extrasAg = subagentesPorPai.get(cid) ?? [];
        const extrasClaude = claudeRes.subagentesPorSessao.get(cid) ?? [];
        if (extrasAg.length === 0 && extrasClaude.length === 0) return no;
        const vistos = new Set(existentes.map(s => s.conversationId));
        const mesclados = [...existentes];
        for (const s of [...extrasAg, ...extrasClaude]) {
          if (vistos.has(s.conversationId)) continue;
          vistos.add(s.conversationId);
          mesclados.push(s);
        }
        return { ...no, subagentes: mesclados };
      });

    for (const item of estadosCarregados) {
      item.estado.registro.nos = anexarSubagentes(item.estado.registro.nos);
    }
    if (estado && !estadosCarregados.some(x => x.slug === slug)) {
      estado.registro.nos = anexarSubagentes(estado.registro.nos);
    }

    const swarms = slug
      ? swarmsTodos.filter(
          s =>
            s.projetoSlug === slug ||
            Boolean(
              estado?.registro.nos.some(
                n => (n.swarmId && s.id === n.swarmId) || (n.conversationId && s.id === n.conversationId),
              ),
            ),
        )
      : swarmsTodos;

    const ehCorePorSlug = new Map(estadosCarregados.map(item => [item.slug, Boolean(item.estado.manifesto.projeto.ehCore)]));
    const projetosComCore = indice.projetos.map(p =>
      ehCorePorSlug.get(p.slug) || p.ehCore ? { ...p, ehCore: true } : p,
    );

    const projetosVivos = estadosCarregados.map(item => {
      const est = item.estado;
      const nos = est.registro.nos;
      return {
        slug: est.manifesto.projeto.slug,
        nome: est.manifesto.projeto.nome,
        ...(est.manifesto.projeto.ehCore ? { ehCore: true } : {}),
        stacks: est.manifesto.projeto.stacks,
        adaptador: est.manifesto.board.adaptador,
        autonomia: est.manifesto.politica.autonomia,
        repositoriosCount: est.manifesto.repositorios.length,
        ultimaVersaoRegras: est.registro.ultimaVersaoRegras,
        nos,
        runningCount: nos.filter(n => n.estado === 'RUNNING').length,
        ordensAtivas: est.ordens.filter(o => o.status !== 'concluida' && o.status !== 'cancelada').length,
        pendentesApr: est.aprovacoes.filter(a => a.status === 'pendente').length,
        alertas: est.alertas,
        grafoConhecimento: obterGrafoConhecimentoLeve(est.manifesto.projeto.slug),
      };
    });

    const estadoComGrafo =
      estado && slug
        ? {
            ...estado,
            grafoConhecimento:
              projetosVivos.find(p => p.slug === slug)?.grafoConhecimento ?? obterGrafoConhecimentoLeve(slug),
          }
        : estado;

    return {
      versao: '2.0.0',
      projetoAtivo: slug,
      projetos: projetosComCore,
      projetosVivos,
      estado: estadoComGrafo,
      swarms,
      swarmsTodos,
      atualizadoEm: new Date().toISOString(),
    };
  }

  async function montarSnapshotAsync(slugSolicitado?: string | null, forcar = false): Promise<SnapshotGerado> {
    const chave = slugSolicitado ?? projetoSelecionadoSse ?? '__auto__';
    const agora = Date.now();
    if (!forcar && cacheSnapshot && cacheSnapshot.chave === chave && agora - cacheSnapshot.criadoEmMs < 1500) {
      return cacheSnapshot.valor;
    }
    const emVoo = promessasEmVoo.get(chave);
    if (emVoo && !forcar) {
      return emVoo;
    }
    const promessa = construirSnapshotAsync(slugSolicitado)
      .then(valor => {
        cacheSnapshot = { chave, valor, criadoEmMs: Date.now() };
        return valor;
      })
      .finally(() => {
        promessasEmVoo.delete(chave);
      });
    promessasEmVoo.set(chave, promessa);
    return promessa;
  }

  function invalidarCacheSnapshot() {
    cacheSnapshot = null;
    cacheGrafoDocs.clear();
  }

  async function transmitirSse(snapshotPronto?: SnapshotGerado): Promise<void> {
    if (clientesSse.size === 0) return;
    const snap = snapshotPronto ?? (await montarSnapshotAsync(undefined, true));
    const dados = `data: ${JSON.stringify(snap)}\n\n`;
    for (const cliente of clientesSse) {
      try {
        cliente.write(dados);
      } catch {
        clientesSse.delete(cliente);
      }
    }
  }

  let servidorTailscale: Server | undefined;
  let urlTailscaleDireta: string | undefined;

  const processarRequisicao = async (req: IncomingMessage, res: ServerResponse) => {
    const addrPrincipal = servidor.address();
    const portaAtual = typeof addrPrincipal === 'object' && addrPrincipal ? addrPrincipal.port : portaInicial;
    const hostHeader = req.headers.host || `127.0.0.1:${portaAtual}`;
    const urlObj = new URL(req.url ?? '/', `http://${hostHeader}`);
    const caminho = urlObj.pathname;
    const origemHeader = String(req.headers.origin ?? '').trim();
    const origemPermitida = !origemHeader || ehOrigemLocalPermitida(origemHeader, portaAtual);
    const corsHeaders = obterHeadersCors(req, portaAtual);
    const responderJson = (targetRes: ServerResponse, status: number, payload: unknown) =>
      responderJsonBase(targetRes, status, payload, corsHeaders);

    try {
      if (req.method === 'OPTIONS') {
        if (!origemPermitida) {
          res.writeHead(403, { vary: 'Origin' }).end();
          return;
        }
        res.writeHead(204, corsHeaders).end();
        return;
      }

      if (caminho === '/favicon.ico') {
        res.writeHead(204, corsHeaders).end();
        return;
      }

      if (caminho === '/health') {
        responderJson(res, 200, {
          ok: true,
          versao: '2.0.0',
          porta: portaAtual,
          ...(urlTailscaleDireta ? { urlTailscaleDireta } : {}),
        });
        return;
      }

      if (caminho === '/preload.js') {
        const preload = obterPreloadPath();
        const conteudo = existsSync(preload) ? readFileSync(preload, 'utf8') : '';
        res.writeHead(200, {
          ...corsHeaders,
          'content-type': 'application/javascript; charset=utf-8',
          'cache-control': 'no-store',
        });
        res.end(conteudo);
        return;
      }

      if (caminho.startsWith('/_sidecar/') && req.method === 'POST') {
        if (!origemPermitida) {
          responderJson(res, 403, { erro: 'Origem não autorizada' });
          return;
        }
        if (!validarTokenMutacao(req, urlObj)) {
          responderJson(res, 401, { error: 'unauthorized' });
          return;
        }
        responderJson(res, 200, {});
        return;
      }

      if (caminho === '/eventos') {
        const slugQuery = urlObj.searchParams.get('projeto');
        if (slugQuery) projetoSelecionadoSse = slugQuery;
        const inicial = await montarSnapshotAsync(slugQuery);
        res.writeHead(200, {
          ...corsHeaders,
          'content-type': 'text/event-stream',
          'cache-control': 'no-store',
          connection: 'keep-alive',
        });
        res.write(`data: ${JSON.stringify(inicial)}\n\n`);
        clientesSse.add(res);
        req.on('close', () => clientesSse.delete(res));
        return;
      }

      if (caminho === '/api/estado' && req.method === 'GET') {
        const slugQuery = urlObj.searchParams.get('projeto');
        responderJson(res, 200, await montarSnapshotAsync(slugQuery));
        return;
      }

      if (caminho === '/api/detectar' && req.method === 'GET') {
        const dir = urlObj.searchParams.get('caminho')?.trim();
        if (!dir) {
          responderJson(res, 400, { erro: 'Informe o parâmetro ?caminho=' });
          return;
        }
        responderJson(res, 200, detectarProjeto(dir));
        return;
      }

      if (caminho === '/api/evidencia' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        const arquivo = urlObj.searchParams.get('arquivo') ?? '';
        let pastaEvidExterna: string | undefined;
        if (slug) {
          try {
            pastaEvidExterna = carregarManifestoProjeto(slug).fontesExternas?.pastaEvidencias;
          } catch {
          }
        }
        const seguro = slug && arquivo ? resolverArquivoEvidenciaSeguro(slug, arquivo, pastaEvidExterna) : null;
        if (!seguro) {
          res.writeHead(404, corsHeaders).end();
          return;
        }
        res.writeHead(200, { ...corsHeaders, 'content-type': seguro.mime, 'cache-control': 'no-store' });
        res.end(readFileSync(seguro.caminho));
        return;
      }

      if (caminho === '/api/ordem/detalhe' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        const id = urlObj.searchParams.get('id') ?? '';
        if (!slug || !id) {
          responderJson(res, 400, { erro: 'Informe ?projeto= e ?id=' });
          return;
        }
        responderJson(res, 200, lerMarkdownOrdem(slug, id));
        return;
      }

      if (caminho === '/api/documentos' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        if (!slug) {
          responderJson(res, 400, { erro: 'Informe ?projeto=' });
          return;
        }
        responderJson(res, 200, { documentos: listarDocumentosProjeto(slug) });
        return;
      }

      if (caminho === '/api/documento' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        const origem = Number.parseInt(urlObj.searchParams.get('origem') ?? '0', 10);
        const arquivo = urlObj.searchParams.get('arquivo') ?? '';
        const doc = lerDocumentoSeguro(slug, origem, arquivo);
        if (doc.tipo === 'markdown' || doc.tipo === 'json') {
          responderJson(res, 200, { tipo: doc.tipo, conteudo: doc.conteudoTexto ?? '' });
          return;
        }
        res.writeHead(200, {
          ...corsHeaders,
          'content-type': doc.mime,
          'x-content-type-options': 'nosniff',
          'cache-control': 'no-store',
        });
        res.end(readFileSync(doc.caminho));
        return;
      }

      if (caminho === '/api/git' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        if (!slug) {
          responderJson(res, 400, { erro: 'Informe ?projeto=' });
          return;
        }
        const forcar = urlObj.searchParams.get('forcar') === '1';
        const agora = Date.now();
        const cached = cacheGit.get(slug);
        if (!forcar && cached && agora - cached.criadoEmMs < 60_000) {
          responderJson(res, 200, cached.valor);
          return;
        }
        const radar = await coletarRadarGitProjetoAsync(slug);
        cacheGit.set(slug, { valor: radar, criadoEmMs: Date.now() });
        responderJson(res, 200, radar);
        return;
      }

      if (caminho === '/api/git/diff' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        const worktree = urlObj.searchParams.get('worktree') ?? '';
        const arquivo = urlObj.searchParams.get('arquivo') ?? undefined;
        const commit = urlObj.searchParams.get('commit') ?? undefined;
        if (!slug || !worktree) {
          responderJson(res, 400, { erro: 'Informe ?projeto= e ?worktree=' });
          return;
        }
        const cached = cacheGit.get(slug)?.valor;
        let autorizadosCache: Set<string> | undefined;
        if (cached) {
          autorizadosCache = new Set<string>();
          for (const r of cached.repositorios) {
            autorizadosCache.add(r.caminho.toLowerCase());
            for (const w of r.worktrees) {
              autorizadosCache.add(w.caminho.toLowerCase());
            }
          }
        }
        responderJson(res, 200, await lerDiffGitSeguroAsync(slug, worktree, { arquivo, commit }, autorizadosCache));
        return;
      }

      if (caminho === '/api/memoria/buscar' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        const q = urlObj.searchParams.get('q') ?? '';
        const limite = Number.parseInt(urlObj.searchParams.get('limite') ?? '10', 10) || 10;
        if (!slug) {
          responderJson(res, 400, { erro: 'Informe ?projeto=' });
          return;
        }
        responderJson(res, 200, {
          projeto: slug,
          consulta: q,
          resultados: buscarMemoriaProjeto(slug, q, { limite }),
        });
        return;
      }

      if (caminho === '/api/memoria/context-pack' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        const ordemId = urlObj.searchParams.get('ordem') ?? undefined;
        const consulta = urlObj.searchParams.get('q') ?? undefined;
        const limiteTokens = Number.parseInt(urlObj.searchParams.get('tokens') ?? '2000', 10) || 2000;
        if (!slug) {
          responderJson(res, 400, { erro: 'Informe ?projeto=' });
          return;
        }
        responderJson(res, 200, montarContextPack(slug, { ordemId, consulta, limiteTokens }));
        return;
      }

      if (caminho === '/api/memoria/sugestoes' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        if (!slug) {
          responderJson(res, 400, { erro: 'Informe ?projeto=' });
          return;
        }
        responderJson(res, 200, {
          projeto: slug,
          sugestoes: sugerirConexoesMemoria(slug, 8),
        });
        return;
      }

      if (caminho === '/api/auth/status' && req.method === 'GET') {
        const acesso = validarAcessoMutacaoRemota(req, urlObj, opcoes.authPath);
        responderJson(res, 200, {
          remoto: acesso.remoto,
          autenticado: acesso.autorizado,
          tailscaleServeCmd: 'tailscale serve --bg http://127.0.0.1:5200',
          ...(urlTailscaleDireta ? { urlTailscaleDireta } : {}),
        });
        return;
      }

      if (caminho === '/api/push/config' && req.method === 'GET') {
        responderJson(res, 200, obterConfigPushPublica(opcoes.notificacoesPath));
        return;
      }

      if (caminho === '/api/comando-mobile/status' && req.method === 'GET') {
        responderJson(res, 200, obterStatusComandoMobile());
        return;
      }

      if (caminho === '/api/finops' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        if (!slug) {
          responderJson(res, 400, { erro: 'Informe ?projeto=' });
          return;
        }
        const snap = await montarSnapshotAsync(slug);
        const nosVivos =
          snap.estado?.manifesto.projeto.slug === slug
            ? snap.estado.registro.nos
            : snap.projetosVivos.find(p => p.slug === slug)?.nos;
        responderJson(res, 200, gerarRelatorioFinOps(slug, nosVivos));
        return;
      }

      if (caminho === '/api/finops/otel' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        if (!slug) {
          responderJson(res, 400, { erro: 'Informe ?projeto=' });
          return;
        }
        const snap = await montarSnapshotAsync(slug);
        const nosVivos =
          snap.estado?.manifesto.projeto.slug === slug
            ? snap.estado.registro.nos
            : snap.projetosVivos.find(p => p.slug === slug)?.nos;
        responderJson(res, 200, exportarOtlpFinOps(gerarRelatorioFinOps(slug, nosVivos)));
        return;
      }

      if (caminho === '/api/replay' && req.method === 'GET') {
        const slug = urlObj.searchParams.get('projeto') ?? '';
        const limite = Number.parseInt(urlObj.searchParams.get('limite') ?? '200', 10) || 200;
        if (!slug) {
          responderJson(res, 400, { erro: 'Informe ?projeto=' });
          return;
        }
        responderJson(res, 200, {
          projeto: slug,
          eventos: listarEventosReplay(slug, limite),
        });
        return;
      }

      if (caminho === '/api/core/painel' && req.method === 'GET') {
        const snap = await montarSnapshotAsync();
        const nosVivosPorSlug = new Map(snap.projetosVivos.map(p => [p.slug, p.nos]));
        const projetoCore = urlObj.searchParams.get('projeto') ?? undefined;
        responderJson(res, 200, gerarPainelCoreConsolidado(projetoCore, nosVivosPorSlug));
        return;
      }

      if (caminho.startsWith('/api/terminal/') && req.method === 'GET') {
        if (!origemPermitida) {
          responderJson(res, 403, { erro: 'Origem não autorizada' });
          return;
        }
        if (!validarTokenMutacao(req, urlObj)) {
          responderJson(res, 401, { erro: 'Token de sidecar ausente ou inválido' });
          return;
        }
        const acessoRemoto = validarAcessoMutacaoRemota(req, urlObj, opcoes.authPath);
        if (!acessoRemoto.autorizado) {
          responderJson(res, 401, {
            erro: 'Token de dispositivo remoto ausente ou inválido',
            codigo: 'TOKEN_REMOTO_REQUERIDO',
          });
          return;
        }
        if (caminho === '/api/terminal/sessoes') {
          responderJson(res, 200, {
            ...verificarTmuxDisponivel(),
            sessoes: listarSessoesTmux(),
          });
          return;
        }
        if (caminho === '/api/terminal/capturar') {
          const sessao = urlObj.searchParams.get('sessao') ?? '';
          const linhas = Number.parseInt(urlObj.searchParams.get('linhas') ?? '160', 10) || 160;
          responderJson(res, 200, capturarPainelTmux(sessao, linhas));
          return;
        }
      }

      const ehMetodoMutacao =
        req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE';

      if (caminho.startsWith('/api/') && ehMetodoMutacao) {
        if (!origemPermitida) {
          responderJson(res, 403, { erro: 'Origem não autorizada' });
          return;
        }
        if (!validarTokenMutacao(req, urlObj)) {
          responderJson(res, 401, { erro: 'Token de sidecar ausente ou inválido' });
          return;
        }
        const acessoRemoto = validarAcessoMutacaoRemota(req, urlObj, opcoes.authPath);
        if (!acessoRemoto.autorizado) {
          responderJson(res, 401, {
            erro: 'Token de dispositivo remoto ausente ou inválido',
            codigo: 'TOKEN_REMOTO_REQUERIDO',
          });
          return;
        }

        if (req.method !== 'POST') {
          responderJson(res, 405, { erro: 'Método não suportado' });
          return;
        }

        if (caminho === '/api/projetos/selecionar') {
          const body = await lerCorpoJson<{ slug: string }>(req);
          const ativado = definirProjetoAtivo(body.slug);
          projetoSelecionadoSse = ativado.slug;
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, projetoAtivo: ativado.slug });
          return;
        }

        if (caminho === '/api/projetos/anexar') {
          const body = await lerCorpoJson<{
            nome: string;
            caminho?: string;
            repositorios?: string[];
            branchBase?: string;
            stacks?: string[];
            modo?: ModoManifesto;
            adaptador?: TipoAdaptadorBoard;
            autonomia?: PoliticaAutonomia;
            nucleosAtivos?: string[];
            pastaFederacao?: string;
            pastaEvidencias?: string;
          }>(req);
          const raiz = body.caminho?.trim() || process.cwd();
          const branchBase = body.branchBase?.trim() || 'main';
          const repos = body.repositorios?.map(r => ({
            nome: r.trim(),
            caminho: join(raiz, r.trim()),
            branchBase,
          }));
          const resAnexo = anexarProjeto({
            caminhoRaiz: raiz,
            nome: body.nome,
            repositorios: repos && repos.length > 0 ? repos : undefined,
            stacks: body.stacks,
            modo: body.modo ?? 'hibrido',
            adaptador: body.adaptador,
            autonomia: body.autonomia,
            nucleosAtivos: body.nucleosAtivos,
          });
          let manifestoFinal = resAnexo.manifesto;
          if (body.pastaFederacao || body.pastaEvidencias) {
            manifestoFinal = vincularFontesExternas(resAnexo.entrada.slug, {
              ...(body.pastaFederacao ? { pastaFederacao: body.pastaFederacao } : {}),
              ...(body.pastaEvidencias ? { pastaEvidencias: body.pastaEvidencias } : {}),
            });
          }
          projetoSelecionadoSse = resAnexo.entrada.slug;
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, entrada: resAnexo.entrada, manifesto: manifestoFinal });
          return;
        }

        if (caminho === '/api/projetos/vincular') {
          const body = await lerCorpoJson<{
            projeto: string;
            pastaFederacao?: string;
            pastaEvidencias?: string;
            pastasDocumentos?: string[];
          }>(req);
          const manifesto = vincularFontesExternas(body.projeto, {
            pastaFederacao: body.pastaFederacao,
            pastaEvidencias: body.pastaEvidencias,
            pastasDocumentos: body.pastasDocumentos,
          });
          cacheGit.delete(body.projeto);
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, manifesto });
          return;
        }

        if (caminho === '/api/aprovacoes/responder') {
          const body = await lerCorpoJson<{
            projeto: string;
            aprId: string;
            decisao: Exclude<StatusAprovacao, 'pendente'>;
            nota?: string;
          }>(req);
          const apr = responderAprovacao(body.projeto, body.aprId, body.decisao, body.nota ?? '');
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, aprovacao: apr });
          return;
        }

        if (caminho === '/api/nos/modelo') {
          const body = await lerCorpoJson<{ projeto: string; noId: string; modelo: string }>(req);
          const no = calibrarModeloNo(body.projeto, body.noId, body.modelo);
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, no });
          return;
        }

        if (caminho === '/api/nos/esforco-lote') {
          const body = await lerCorpoJson<{
            projeto: string;
            perfilId?: string;
            alteracoesNos: Array<{ noId: string; modelo: string }>;
            esforcoWorkers?: Record<string, string>;
            publicarNoMural?: boolean;
            perfisCustom?: PreferenciasOperador['perfisCustom'];
          }>(req);
          const resultado = calibrarEsforcoEmLote(body.projeto, {
            perfilId: body.perfilId,
            alteracoesNos: Array.isArray(body.alteracoesNos) ? body.alteracoesNos : [],
            esforcoWorkers: body.esforcoWorkers,
            publicarNoMural: Boolean(body.publicarNoMural),
            perfisCustom: body.perfisCustom,
          });
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, ...resultado });
          return;
        }

        if (caminho === '/api/mural') {
          const body = await lerCorpoJson<{
            projeto: string;
            de?: string;
            para?: string;
            tipo?: TipoMensagemMural;
            assunto: string;
          }>(req);
          const msg = enviarMensagemMural(body.projeto, {
            de: body.de ?? 'orquestrador',
            para: body.para ?? 'todos',
            tipo: body.tipo ?? 'COORDENACAO',
            assunto: body.assunto,
          });
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, mensagem: msg });
          return;
        }

        if (caminho === '/api/regras/publicar') {
          const body = await lerCorpoJson<{ projeto: string; resumo: string; autor?: string }>(req);
          const pub = publicarRegra(body.projeto, body.resumo, body.autor ?? 'orquestrador');
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, ...pub });
          return;
        }

        if (caminho === '/api/core/propagar') {
          const body = await lerCorpoJson<{
            projetoCore?: string;
            destinos?: string[];
            assunto: string;
            corpo?: string;
            tipo?: TipoMensagemMural;
            publicarRegra?: boolean;
          }>(req);
          const indiceAtual = listarProjetosAnexados();
          const coreSlug =
            body.projetoCore?.trim() ||
            indiceAtual.projetos.find(p => p.ehCore)?.slug ||
            '';
          if (!coreSlug) {
            responderJson(res, 400, { erro: 'Nenhum projeto Core configurado.' });
            return;
          }
          if (!body.assunto?.trim()) {
            responderJson(res, 400, { erro: 'Informe assunto' });
            return;
          }
          try {
            const resultado = propagarDoCoreParaProjetos(coreSlug, {
              destinos: body.destinos,
              assunto: body.assunto,
              corpo: body.corpo,
              tipo: body.tipo,
              publicarRegra: body.publicarRegra,
            });
            invalidarCacheSnapshot();
            await transmitirSse();
            responderJson(res, 200, { ok: true, ...resultado });
          } catch (erro) {
            const msg = erro instanceof Error ? erro.message : String(erro);
            const status = msg.includes('ERRO_ISOLAMENTO_PROJETOS') ? 403 : 400;
            responderJson(res, status, { erro: msg });
          }
          return;
        }

        if (caminho === '/api/core/sync-satelite') {
          const body = await lerCorpoJson<{ projeto: string; noId?: string }>(req);
          if (!body.projeto?.trim()) {
            responderJson(res, 400, { erro: 'Informe projeto' });
            return;
          }
          const resultado = confirmarSyncRegraDetalhado(body.projeto.trim(), body.noId ?? 'todos');
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, ...resultado });
          return;
        }

        if (caminho === '/api/regras/sync') {
          const body = await lerCorpoJson<{ projeto: string; noId?: string }>(req);
          const resultado = confirmarSyncRegraDetalhado(body.projeto, body.noId ?? 'todos');
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, ...resultado });
          return;
        }

        if (caminho === '/api/preferencias/favorito') {
          const body = await lerCorpoJson<{
            projeto: string;
            item: Omit<FavoritoProjeto, 'criadoEm'>;
          }>(req);
          const preferencias: PreferenciasOperador = alternarFavoritoProjeto(body.projeto, body.item);
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, preferencias });
          return;
        }

        if (caminho === '/api/preferencias/revisada') {
          const body = await lerCorpoJson<{
            projeto: string;
            ordemId: string;
            revisada?: boolean;
          }>(req);
          const preferencias: PreferenciasOperador = alternarOrdemRevisada(
            body.projeto,
            body.ordemId,
            body.revisada,
          );
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, preferencias });
          return;
        }

        if (caminho === '/api/obsidian/sincronizar') {
          const body = await lerCorpoJson<{ projeto?: string; todos?: boolean }>(req);
          const indiceAtual = listarProjetosAnexados();
          const slugs = body.todos
            ? indiceAtual.projetos.map(p => p.slug)
            : [
                body.projeto?.trim() ||
                  projetoSelecionadoSse ||
                  indiceAtual.projetoAtivo ||
                  indiceAtual.projetos[0]?.slug ||
                  '',
              ].filter(Boolean);
          const resultados = slugs.map(s => sincronizarNotaVivaObsidian(s, 'manual-ui'));
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, { ok: true, resultados });
          return;
        }

        if (caminho === '/api/memoria/reindexar') {
          const body = await lerCorpoJson<{ projeto: string }>(req);
          if (!body.projeto) {
            responderJson(res, 400, { erro: 'Informe projeto' });
            return;
          }
          const resumo = sincronizarIndiceMemoriaProjeto(body.projeto);
          responderJson(res, 200, { ok: true, resumo });
          return;
        }

        if (caminho === '/api/auth/verificar') {
          const acesso = validarAcessoMutacaoRemota(req, urlObj, opcoes.authPath);
          responderJson(res, 200, { ok: true, remoto: acesso.remoto, autenticado: acesso.autorizado });
          return;
        }

        if (caminho === '/api/push/config') {
          const body = await lerCorpoJson<{
            habilitado?: boolean;
            webhookNtfyUrl?: string;
            telegramBotToken?: string;
            telegramChatId?: string;
          }>(req);
          const config = salvarConfigPush(body, opcoes.notificacoesPath);
          responderJson(res, 200, { ok: true, config });
          return;
        }

        if (caminho === '/api/push/subscrever') {
          const body = await lerCorpoJson<{ endpoint: string; keys?: Record<string, string> }>(req);
          const config = registrarSubscricaoPush(body, opcoes.notificacoesPath);
          responderJson(res, 200, { ok: true, config });
          return;
        }

        if (caminho === '/api/push/testar') {
          const resPush = await enviarAlertaPush(
            'Teste de Alerta Vitral',
            'Canal de notificações remotas ativo e validado.',
            { tipo: 'teste' },
            opcoes.notificacoesPath,
          );
          responderJson(res, 200, { ok: true, ...resPush });
          return;
        }

        if (caminho === '/api/terminal/criar') {
          const body = await lerCorpoJson<{ nome: string; cwd?: string }>(req);
          const criada = criarSessaoTmux(body.nome || '', body.cwd);
          responderJson(res, 200, { ok: true, ...criada });
          return;
        }

        if (caminho === '/api/terminal/enviar') {
          const body = await lerCorpoJson<{
            sessao: string;
            texto?: string;
            teclaEspecial?: string;
            enviarEnter?: boolean;
          }>(req);
          const env = enviarParaTmux(body.sessao || '', {
            texto: body.texto,
            teclaEspecial: body.teclaEspecial,
            enviarEnter: body.enviarEnter,
          });
          responderJson(res, 200, env);
          return;
        }

        if (caminho === '/api/terminal/encerrar') {
          const body = await lerCorpoJson<{ sessao: string }>(req);
          const enc = encerrarSessaoTmux(body.sessao || '');
          responderJson(res, 200, enc);
          return;
        }

        if (caminho === '/api/ordens/despachar') {
          const body = await lerCorpoJson<PayloadDespachoOrdemMobile>(req);
          const resultado = despacharOrdemComandoMobile(body, projetoSelecionadoSse);
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, resultado);
          return;
        }

        if (caminho === '/api/comando-mobile') {
          const body = await lerCorpoJson<PayloadComandoMobile>(req);
          const resultado = await executarComandoMobile(body, projetoSelecionadoSse);
          invalidarCacheSnapshot();
          await transmitirSse();
          responderJson(res, 200, resultado);
          return;
        }

        responderJson(res, 404, { erro: 'Rota API desconhecida' });
        return;
      }

      if (existsSync(uiDistDir)) {
        const rel = caminho === '/' ? 'index.html' : caminho.replace(/^\/+/, '');
        const candidato = resolve(uiDistDir, rel);
        if (candidato.startsWith(resolve(uiDistDir)) && existsSync(candidato) && statSync(candidato).isFile()) {
          const mime = MIME_ESTATICOS[extname(candidato).toLowerCase()] ?? 'application/octet-stream';
          res.writeHead(200, { ...corsHeaders, 'content-type': mime, 'cache-control': 'no-store' });
          res.end(readFileSync(candidato));
          return;
        }
        const indexHtml = join(uiDistDir, 'index.html');
        if (existsSync(indexHtml)) {
          res.writeHead(200, {
            ...corsHeaders,
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
          });
          res.end(readFileSync(indexHtml));
          return;
        }
      }

      res.writeHead(200, { ...corsHeaders, 'content-type': 'text/html; charset=utf-8' });
      res.end('<html><body><h1>Vitral 3.0 Sidecar</h1><p>UI ainda não compilada. Execute npm run build:ui.</p></body></html>');
    } catch (erro) {
      if (erro instanceof ErroComandoMobile) {
        responderJson(res, erro.status, {
          erro: sanitizarTexto(erro.message, 320),
          ...(erro.codigo ? { codigo: erro.codigo } : {}),
        });
        return;
      }
      const msgBruta = erro instanceof Error ? erro.message : 'Erro interno ao processar requisição.';
      const msg = sanitizarTexto(msgBruta, 320) || 'Erro interno ao processar requisição.';
      responderJson(res, 400, { erro: msg });
    }
  };

  const servidor = createServer(processarRequisicao);

  const heartbeat = setInterval(() => {
    for (const cliente of clientesSse) {
      try {
        cliente.write(': vivo\n\n');
      } catch {
        clientesSse.delete(cliente);
      }
    }
  }, 15000);

  let ultimaAssinatura = '';
  let aprsNotificadas = new Set<string>();
  let ordensBloqueadasNotificadas = new Set<string>();
  let watcherInicializado = false;
  let encerrado = false;
  let watcherTimer: ReturnType<typeof setTimeout> | null = null;

  const agendarWatcher = () => {
    if (encerrado) return;
    watcherTimer = setTimeout(async () => {
      if (encerrado) return;
      if (clientesSse.size > 0) {
        try {
          const snap = await montarSnapshotAsync(undefined, true);
          const slugAtivoSnap = snap.estado?.manifesto.projeto.slug;
          const aprsAtuais = new Set(
            (snap.estado?.aprovacoes ?? [])
              .filter(a => a.status === 'pendente')
              .map(a => `${slugAtivoSnap}:${a.id}`),
          );
          const bloqueadasAtuais = new Set(
            (snap.estado?.ordens ?? [])
              .filter(o => o.status === 'bloqueada')
              .map(o => `${slugAtivoSnap}:${o.id}`),
          );
          if (watcherInicializado && slugAtivoSnap) {
            for (const apr of snap.estado?.aprovacoes ?? []) {
              if (apr.status === 'pendente' && !aprsNotificadas.has(`${slugAtivoSnap}:${apr.id}`)) {
                void enviarAlertaPush(
                  `Nova APR pendente: ${apr.id}`,
                  apr.titulo,
                  { projeto: slugAtivoSnap, tipo: 'apr', refId: apr.id },
                  opcoes.notificacoesPath,
                );
              }
            }
            for (const ord of snap.estado?.ordens ?? []) {
              if (ord.status === 'bloqueada' && !ordensBloqueadasNotificadas.has(`${slugAtivoSnap}:${ord.id}`)) {
                void enviarAlertaPush(
                  `Ordem bloqueada: ${ord.id}`,
                  ord.titulo,
                  { projeto: slugAtivoSnap, tipo: 'bloqueio', refId: ord.id },
                  opcoes.notificacoesPath,
                );
              }
            }
          }
          aprsNotificadas = aprsAtuais;
          ordensBloqueadasNotificadas = bloqueadasAtuais;
          watcherInicializado = true;
          const assinatura = JSON.stringify({
            p: snap.projetoAtivo,
            r: snap.estado?.registro.ultimaVersaoRegras,
            c: snap.estado?.changelog.length,
            n: snap.estado?.registro.nos.map(
              x =>
                `${x.id}:${x.origemDescoberta ?? ''}:${x.estado}:${x.modelo}:${x.syncRegras}:${x.ultimaAtividade}:${x.atividadeAtual ?? ''}:${x.tokens?.turnosTotal ?? 0}:${(x.subagentes ?? []).map(s => `${s.conversationId}:${s.estado}:${s.ultimaAtividade}`).join(',')}`,
            ),
            o: snap.estado?.ordens.map(x => `${x.id}:${x.status}:${x.etapa}:${x.atualizadaEm}`),
            a: snap.estado?.aprovacoes.map(x => `${x.id}:${x.status}`),
            m: snap.estado?.mural[0]?.id,
            sw: snap.swarmsTodos.map(
              s =>
                `${s.id}:${s.projetoSlug ?? ''}:${s.situacao}:${s.atualizadoEm}:${s.grupos.map(g => `${g.feito}/${g.total}`).join(',')}:${s.workers.map(w => `${w.id}:${w.estado}`).join(',')}`,
            ),
            pv: snap.projetosVivos.map(
              p =>
                `${p.slug}:${p.runningCount}:${p.pendentesApr}:${p.ordensAtivas}:${p.nos.map(n => `${n.id}:${n.origemDescoberta ?? ''}=${n.estado}:${n.tokens?.turnosTotal ?? 0}[${(n.subagentes ?? []).map(s => `${s.conversationId}:${s.estado}:${s.ultimaAtividade}`).join(',')}]`).join(',')}`,
            ),
          });
          if (assinatura !== ultimaAssinatura) {
            ultimaAssinatura = assinatura;
            await transmitirSse(snap);
          }
        } catch {
        }
      }
      agendarWatcher();
    }, 2000);
  };
  agendarWatcher();

  let reutilizouExistente = false;
  const tentarListen = (porta: number): Promise<number> =>
    new Promise((aceitar, recusar) => {
      const onError = (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
          if (!temPortaAntigravity && opcoes.abrirNavegador && porta !== 0) {
            servidor.removeListener('error', onError);
            reutilizouExistente = true;
            abrirNoNavegador(`http://127.0.0.1:${porta}`);
            aceitar(porta);
            return;
          }
          if (permitirFallback && porta !== 0) {
            servidor.removeListener('error', onError);
            tentarListen(0).then(aceitar, recusar);
            return;
          }
        }
        recusar(err);
      };
      servidor.once('error', onError);
      servidor.listen(porta, '127.0.0.1', () => {
        servidor.removeListener('error', onError);
        const addr = servidor.address();
        aceitar(typeof addr === 'object' && addr ? addr.port : porta);
      });
    });

  const portaFinal = await tentarListen(portaInicial);
  const endereco = `http://127.0.0.1:${portaFinal}`;
  if (reutilizouExistente) {
    clearInterval(heartbeat);
    if (watcherTimer) clearTimeout(watcherTimer);
    encerrado = true;
    return {
      servidor,
      porta: portaFinal,
      endereco,
      jaEmExecucao: true,
      fechar: async () => {},
    };
  }
  console.log(`[sidecar] listening on 127.0.0.1:${portaFinal}`);
  const ativarTailscale =
    opcoes.bindTailscale !== undefined ? opcoes.bindTailscale : process.env.VITRAL_BIND_TAILSCALE === '1';
  if (ativarTailscale) {
    const ipTailscale = detectarIpTailscale();
    if (ipTailscale) {
      const srvTs = createServer(processarRequisicao);
      const iniciouTs = await new Promise<boolean>(aceitar => {
        const onError = (err: NodeJS.ErrnoException) => {
          srvTs.removeListener('error', onError);
          console.warn(`[sidecar] tailscale bind falhou em ${ipTailscale}:${portaFinal}: ${err.message}`);
          aceitar(false);
        };
        srvTs.once('error', onError);
        srvTs.listen(portaFinal, ipTailscale, () => {
          srvTs.removeListener('error', onError);
          aceitar(true);
        });
      });
      if (iniciouTs) {
        servidorTailscale = srvTs;
        urlTailscaleDireta = `http://${ipTailscale}:${portaFinal}`;
        console.log(`[sidecar] tailscale listening on ${ipTailscale}:${portaFinal}`);
      }
    } else {
      console.warn('[sidecar] VITRAL_BIND_TAILSCALE ativo, mas nenhum IPv4 100.64.0.0/10 foi encontrado');
    }
  }
  if (opcoes.abrirNavegador) abrirNoNavegador(endereco);

  return {
    servidor,
    ...(servidorTailscale ? { servidorTailscale } : {}),
    porta: portaFinal,
    endereco,
    ...(urlTailscaleDireta ? { urlTailscaleDireta } : {}),
    fechar: async () => {
      encerrado = true;
      clearInterval(heartbeat);
      if (watcherTimer) clearTimeout(watcherTimer);
      for (const cliente of clientesSse) {
        try {
          cliente.end();
        } catch {
        }
      }
      clientesSse.clear();
      servidor.closeIdleConnections?.();
      servidorTailscale?.closeIdleConnections?.();
      const fechamentos: Array<Promise<void>> = [
        new Promise<void>(resolveClose => servidor.close(() => resolveClose())),
      ];
      if (servidorTailscale) {
        const srvTsFechar = servidorTailscale;
        fechamentos.push(new Promise<void>(resolveClose => srvTsFechar.close(() => resolveClose())));
      }
      await Promise.all(fechamentos);
    },
  };
}
