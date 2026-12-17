import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { carregarEstadoProjeto } from './federacao.js';
import { obterCaminhosProjeto } from './paths.js';
import { garantirPasta, sanitizarTexto } from './store.js';
import type {
  EventoReplay,
  ItemFinOpsNo,
  ItemFinOpsOrdem,
  NoEquipe,
  RelatorioFinOps,
  SpanOtelGenAi,
} from './types.js';

interface TabelaPrecoModelo {
  entradaPorMilhao: number;
  saidaPorMilhao: number;
  cachePorMilhao: number;
}

function obterTabelaPreco(modelo: string): TabelaPrecoModelo {
  const m = modelo.toLowerCase();
  if (m.includes('hydrogen') || m.includes('flash') || m.includes('lite') || m.includes('low') || m.includes('haiku')) {
    return { entradaPorMilhao: 0.35, saidaPorMilhao: 1.4, cachePorMilhao: 0.035 };
  }
  if (m.includes('neon') || m.includes('xhigh') || m.includes('high') || m.includes('opus') || m.includes('pro')) {
    return { entradaPorMilhao: 3.5, saidaPorMilhao: 14.0, cachePorMilhao: 0.35 };
  }
  return { entradaPorMilhao: 1.5, saidaPorMilhao: 6.0, cachePorMilhao: 0.15 };
}

export function estimarCustoTokensUsd(
  modelo: string,
  entrada: number,
  saida: number,
  cache: number,
): { custoUsd: number; economiaCacheUsd: number } {
  const precos = obterTabelaPreco(modelo);
  const ent = Math.max(0, entrada);
  const sai = Math.max(0, saida);
  const cac = Math.max(0, cache);
  const custoEntrada = (ent / 1_000_000) * precos.entradaPorMilhao;
  const custoSaida = (sai / 1_000_000) * precos.saidaPorMilhao;
  const custoCache = (cac / 1_000_000) * precos.cachePorMilhao;
  const custoSemCache = (cac / 1_000_000) * precos.entradaPorMilhao;
  const custoUsd = Number((custoEntrada + custoSaida + custoCache).toFixed(4));
  const economiaCacheUsd = Number(Math.max(0, custoSemCache - custoCache).toFixed(4));
  return { custoUsd, economiaCacheUsd };
}

function garantirTabelasFinOpsReplay(db: DatabaseSync): void {
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS eventos_replay (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      criado_em TEXT NOT NULL,
      tipo TEXT NOT NULL,
      alvo TEXT NOT NULL,
      resumo TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS telemetria_ordens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ordem_id TEXT NOT NULL,
      no_id TEXT NOT NULL,
      modelo TEXT NOT NULL,
      tokens_entrada INTEGER NOT NULL DEFAULT 0,
      tokens_saida INTEGER NOT NULL DEFAULT 0,
      tokens_cache INTEGER NOT NULL DEFAULT 0,
      custo_estimado_usd REAL NOT NULL DEFAULT 0,
      duracao_ms INTEGER NOT NULL DEFAULT 0,
      rodadas_review INTEGER NOT NULL DEFAULT 0,
      registrado_em TEXT NOT NULL
    );
  `);
}

function comBancoFinOps<T>(slug: string, fn: (db: DatabaseSync) => T): T {
  const caminhos = obterCaminhosProjeto(slug);
  garantirPasta(caminhos.raizEstado);
  const db = new DatabaseSync(caminhos.memoriaDb);
  try {
    garantirTabelasFinOpsReplay(db);
    return fn(db);
  } finally {
    db.close();
  }
}

export function registrarTelemetriaOrdem(
  slug: string,
  dados: {
    ordemId: string;
    noId: string;
    modelo: string;
    tokensEntrada?: number;
    tokensSaida?: number;
    tokensCache?: number;
    duracaoMs?: number;
    rodadasReview?: number;
  },
): { custoEstimadoUsd: number } {
  const ent = Math.max(0, dados.tokensEntrada ?? 0);
  const sai = Math.max(0, dados.tokensSaida ?? 0);
  const cac = Math.max(0, dados.tokensCache ?? 0);
  const { custoUsd } = estimarCustoTokensUsd(dados.modelo, ent, sai, cac);

  comBancoFinOps(slug, db => {
    db.prepare(
      `INSERT INTO telemetria_ordens (
        ordem_id, no_id, modelo, tokens_entrada, tokens_saida, tokens_cache,
        custo_estimado_usd, duracao_ms, rodadas_review, registrado_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      sanitizarTexto(dados.ordemId, 40),
      sanitizarTexto(dados.noId, 60),
      sanitizarTexto(dados.modelo, 60),
      ent,
      sai,
      cac,
      custoUsd,
      Math.max(0, dados.duracaoMs ?? 0),
      Math.max(0, dados.rodadasReview ?? 0),
      new Date().toISOString(),
    );
  });

  return { custoEstimadoUsd: custoUsd };
}

function hexIdDeterministico(seed: string, bytesLen: number): string {
  return createHash('sha256').update(seed).digest('hex').slice(0, bytesLen * 2);
}

function isoParaUnixNano(iso?: string): string {
  const ms = iso ? Date.parse(iso) : Date.now();
  const safeMs = Number.isNaN(ms) ? Date.now() : ms;
  return `${Math.max(0, Math.floor(safeMs))}000000`;
}

export function gerarRelatorioFinOps(slug: string, nosVivos?: NoEquipe[]): RelatorioFinOps {
  const estado = carregarEstadoProjeto(slug);
  const nos = nosVivos ?? estado.registro.nos;
  const agora = new Date().toISOString();

  const telemetriaDb = new Map<
    string,
    { custoUsd: number; duracaoMs: number; rodadas: number; modelo: string }
  >();
  if (existsSync(obterCaminhosProjeto(slug).memoriaDb)) {
    try {
      comBancoFinOps(slug, db => {
        const rows = db
          .prepare(
            `SELECT ordem_id, modelo, SUM(custo_estimado_usd) AS custo, SUM(duracao_ms) AS duracao, MAX(rodadas_review) AS rodadas
             FROM telemetria_ordens
             GROUP BY ordem_id`,
          )
          .all() as Array<{
          ordem_id: string;
          modelo: string | null;
          custo: number | null;
          duracao: number | null;
          rodadas: number | null;
        }>;
        for (const r of rows) {
          telemetriaDb.set(r.ordem_id, {
            custoUsd: Number(r.custo ?? 0),
            duracaoMs: Number(r.duracao ?? 0),
            rodadas: Number(r.rodadas ?? 0),
            modelo: String(r.modelo ?? ''),
          });
        }
      });
    } catch {
    }
  }

  let totalTokensEntrada = 0;
  let totalTokensSaida = 0;
  let totalTokensCache = 0;
  let custoTotalNos = 0;
  let economiaCacheTotal = 0;

  const porNo: ItemFinOpsNo[] = nos.map(no => {
    const tk = no.tokens;
    const entrada = tk?.entradaTotal ?? 0;
    const saida = tk?.saidaTotal ?? 0;
    const cache = tk?.cacheLeituraTotal ?? 0;
    const turnos = tk?.turnosTotal ?? 0;
    const denom = entrada + cache;
    const taxaCachePct = tk?.taxaCachePct ?? (denom > 0 ? Math.round((cache / denom) * 100) : 0);
    const modeloUsado = no.modeloDetectado || no.modelo || 'Neon Medium';
    const { custoUsd, economiaCacheUsd } = estimarCustoTokensUsd(modeloUsado, entrada, saida, cache);

    totalTokensEntrada += entrada;
    totalTokensSaida += saida;
    totalTokensCache += cache;
    custoTotalNos += custoUsd;
    economiaCacheTotal += economiaCacheUsd;

    return {
      id: no.id,
      nome: no.nome,
      tipo: no.tipo,
      modelo: modeloUsado,
      turnos,
      entrada,
      saida,
      cache,
      taxaCachePct,
      custoEstimadoUsd: custoUsd,
      economiaCacheUsd,
    };
  });

  porNo.sort((a, b) => b.custoEstimadoUsd - a.custoEstimadoUsd || b.turnos - a.turnos);

  const porOrdem: ItemFinOpsOrdem[] = estado.ordens.map(o => {
    const dbReg = telemetriaDb.get(o.id);
    const modelo = dbReg?.modelo || o.metricas?.modeloUsado || '-';
    const custoOrdem =
      dbReg && dbReg.custoUsd > 0
        ? Number(dbReg.custoUsd.toFixed(4))
        : 0;
    return {
      ordemId: o.id,
      titulo: o.titulo,
      timeId: o.timeId,
      status: o.status,
      complexidade: o.complexidade,
      modelo,
      duracaoMinutos:
        o.metricas?.duracaoMinutos ??
        (dbReg && dbReg.duracaoMs > 0 ? Number((dbReg.duracaoMs / 60_000).toFixed(2)) : null),
      rodadasReview: o.metricas?.rodadasReview ?? (dbReg && dbReg.rodadas > 0 ? dbReg.rodadas : null),
      arquivosAlterados: o.metricas?.arquivosAlterados ?? null,
      testesPassaram: o.metricas?.testesPassaram ?? null,
      custoEstimadoUsd: custoOrdem,
    };
  });

  const custoExtraOrdensDb = porOrdem.reduce((acc, o) => acc + o.custoEstimadoUsd, 0);
  const custoTotalEstimadoUsd = Number((custoTotalNos > 0 ? custoTotalNos : custoExtraOrdensDb).toFixed(4));
  const denomGlobal = totalTokensEntrada + totalTokensCache;
  const taxaCacheMediaPct = denomGlobal > 0 ? Math.round((totalTokensCache / denomGlobal) * 100) : 0;

  const recomendacoes: string[] = [];
  for (const item of porNo) {
    if (item.turnos >= 5 && item.taxaCachePct < 45) {
      recomendacoes.push(
        `${item.nome} está com ${item.taxaCachePct}% de cache hit em ${item.turnos} turnos — use Context Pack (vitral_context_pack) para estabilizar o prompt base.`,
      );
    }
    const mLow = item.modelo.toLowerCase();
    if (item.tipo === 'nucleo' && (mLow.includes('high') || mLow.includes('opus')) && item.custoEstimadoUsd > 0.5) {
      recomendacoes.push(
        `Núcleo ${item.nome} opera com ${item.modelo} ($${item.custoEstimadoUsd.toFixed(2)}) — considere perfil leve (Hydrogen/Flash) para consultas somente leitura.`,
      );
    }
  }
  for (const ord of porOrdem) {
    if ((ord.rodadasReview ?? 0) >= 3) {
      recomendacoes.push(
        `${ord.ordemId} teve ${ord.rodadasReview} rodadas de revisão — reforce definição de contrato antes de despachar tarefas similares.`,
      );
    }
  }
  if (recomendacoes.length === 0) {
    recomendacoes.push('Eficiência equilibrada: nenhuma anomalia de cache ou sobrecarga de tier detectada.');
  }

  const traceBase = hexIdDeterministico(`vitral:${slug}:${agora.slice(0, 10)}`, 16);
  const spansOtel: SpanOtelGenAi[] = [];
  for (const item of porNo) {
    if (item.turnos === 0 && item.entrada === 0 && item.cache === 0) continue;
    spansOtel.push({
      traceId: traceBase,
      spanId: hexIdDeterministico(`${slug}:no:${item.id}`, 8),
      name: `gen_ai.agent.${item.id}`,
      startTimeUnixNano: isoParaUnixNano(agora),
      endTimeUnixNano: isoParaUnixNano(agora),
      attributes: {
        'gen_ai.system': 'vitral',
        'gen_ai.operation.name': 'agent_session',
        'gen_ai.agent.name': item.nome,
        'gen_ai.request.model': item.modelo,
        'gen_ai.usage.input_tokens': item.entrada,
        'gen_ai.usage.output_tokens': item.saida,
        'gen_ai.usage.cache_read_input_tokens': item.cache,
        'vitral.project': slug,
        'vitral.node.type': item.tipo,
        'vitral.cost_usd': item.custoEstimadoUsd,
      },
    });
  }
  for (const ord of porOrdem) {
    spansOtel.push({
      traceId: traceBase,
      spanId: hexIdDeterministico(`${slug}:ord:${ord.ordemId}`, 8),
      name: `vitral.order.${ord.ordemId}`,
      startTimeUnixNano: isoParaUnixNano(agora),
      endTimeUnixNano: isoParaUnixNano(agora),
      attributes: {
        'gen_ai.system': 'vitral',
        'gen_ai.operation.name': 'order_delivery',
        'gen_ai.agent.name': ord.timeId,
        'gen_ai.request.model': ord.modelo,
        'vitral.project': slug,
        'vitral.order.id': ord.ordemId,
        'vitral.order.status': ord.status,
        'vitral.order.complexity': ord.complexidade,
        'vitral.cost_usd': ord.custoEstimadoUsd,
      },
    });
  }

  return {
    projeto: slug,
    geradoEm: agora,
    totalTokensEntrada,
    totalTokensSaida,
    totalTokensCache,
    taxaCacheMediaPct,
    custoTotalEstimadoUsd,
    economiaCacheEstimadaUsd: Number(economiaCacheTotal.toFixed(4)),
    porNo,
    porOrdem,
    recomendacoes: recomendacoes.slice(0, 6),
    spansOtel,
  };
}

export function exportarOtlpFinOps(relatorio: RelatorioFinOps) {
  return {
    resourceSpans: [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: 'vitral' } },
            { key: 'service.version', value: { stringValue: '3.0.0' } },
            { key: 'vitral.project', value: { stringValue: relatorio.projeto } },
          ],
        },
        scopeSpans: [
          {
            scope: { name: 'vitral.finops.genai', version: '1.0.0' },
            spans: relatorio.spansOtel,
          },
        ],
      },
    ],
  };
}

export function listarEventosReplay(slug: string, limite = 200): EventoReplay[] {
  const estado = carregarEstadoProjeto(slug);
  const combinados: EventoReplay[] = [];
  const chavesVistas = new Set<string>();

  const adicionar = (ev: EventoReplay) => {
    const chave = `${ev.tipo}:${ev.alvo}:${ev.criadoEm.slice(0, 16)}`;
    if (chavesVistas.has(chave)) return;
    chavesVistas.add(chave);
    combinados.push(ev);
  };

  if (existsSync(obterCaminhosProjeto(slug).memoriaDb)) {
    try {
      comBancoFinOps(slug, db => {
        const rows = db
          .prepare('SELECT id, criado_em, tipo, alvo, resumo, payload_json FROM eventos_replay ORDER BY id ASC LIMIT 400')
          .all() as Array<{
          id: number;
          criado_em: string;
          tipo: string;
          alvo: string;
          resumo: string;
          payload_json: string;
        }>;
        for (const r of rows) {
          let payload: Record<string, unknown> = {};
          try {
            payload = JSON.parse(r.payload_json) as Record<string, unknown>;
          } catch {
          }
          const tipoNormalizado: EventoReplay['tipo'] =
            r.tipo === 'aprovacao' || r.tipo === 'mural' || r.tipo === 'regra' || r.tipo === 'no'
              ? r.tipo
              : 'ordem';
          adicionar({
            id: `db-${r.id}`,
            criadoEm: r.criado_em,
            tipo: tipoNormalizado,
            alvo: r.alvo,
            noId: typeof payload.timeId === 'string' ? payload.timeId : typeof payload.de === 'string' ? payload.de : undefined,
            resumo: sanitizarTexto(r.resumo, 200),
          });
        }
      });
    } catch {
    }
  }

  for (const o of estado.ordens) {
    adicionar({
      id: `ord-c-${o.id}`,
      criadoEm: o.criadaEm || o.atualizadaEm,
      tipo: 'ordem',
      alvo: o.id,
      noId: o.timeId,
      resumo: `${o.id} (${o.status}) — ${sanitizarTexto(o.titulo, 120)}`,
      detalhe: o.repositorios.join(', ') || undefined,
    });
  }

  for (const a of estado.aprovacoes) {
    adicionar({
      id: `apr-${a.id}`,
      criadoEm: a.resolvidaEm || a.criadaEm,
      tipo: 'aprovacao',
      alvo: a.id,
      noId: a.timeId,
      resumo: `${a.id} [${a.status}] — ${sanitizarTexto(a.titulo, 120)}`,
    });
  }

  for (const m of estado.mural) {
    adicionar({
      id: `mural-${m.id}`,
      criadoEm: m.criadaEm,
      tipo: 'mural',
      alvo: m.id,
      noId: m.de,
      resumo: `${m.de} → ${m.para}: ${sanitizarTexto(m.assunto, 120)}`,
    });
  }

  for (const c of estado.changelog) {
    adicionar({
      id: `regra-${c.versao}`,
      criadoEm: `${c.data}T12:00:00Z`,
      tipo: 'regra',
      alvo: c.versao,
      noId: c.autor,
      resumo: `Regra ${c.versao}: ${sanitizarTexto(c.resumo, 140)}`,
    });
  }

  combinados.sort((a, b) => a.criadoEm.localeCompare(b.criadoEm) || a.id.localeCompare(b.id));
  return combinados.slice(-Math.max(1, Math.min(500, limite)));
}
