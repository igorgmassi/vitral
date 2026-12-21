import { closeSync, existsSync, fstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  formatarNomeModeloCurto,
  lerTelemetriaTranscriptConversa,
  sanitizarTexto,
  type SubagenteConversa,
} from '@vitral/core';
import { caminhoDbAntigravityPadrao } from './conversas-temporarias.js';

export interface OpcoesDescobertaSubagentes {
  parentIds: string[];
  dbPath?: string;
  brainDirs?: string[];
  agoraMs?: number;
  janelaRecenteHoras?: number;
  limitePorPai?: number;
}

interface LinhaSubagente {
  conversation_id: string;
  parent_conversation_id: string;
  status: string | null;
  last_modified_time: string | null;
  killed: number | null;
  agent_name?: string | null;
  not_fully_idle?: number | null;
  nesting_depth?: number | null;
}

interface InfoInvokeSubagente {
  role?: string;
  model?: string;
}

interface RawToolCallSub {
  name?: string;
  args?: Record<string, unknown>;
  arguments?: Record<string, unknown>;
}

interface RawTranscriptSub {
  type?: string;
  tool_calls?: RawToolCallSub[];
  content?: string;
}

const REGEX_ID = /^[0-9a-f-]{8,}$/i;
const REGEX_CONV_ID_RESULTADO = /conversationId["']?\s*[:=]\s*["']?([0-9a-f-]{8,})/gi;
const MAX_BYTES_CAUDA_PAI = 512 * 1024;

const cacheMapaInvokesPorPai = new Map<
  string,
  { mtimeMs: number; size: number; mapa: Map<string, InfoInvokeSubagente> }
>();

function parseTimestampIsoMs(raw: string | null | undefined): { ms: number; iso: string } {
  const texto = String(raw ?? '').trim();
  if (!texto || texto.startsWith('0001-')) {
    return { ms: 0, iso: '' };
  }
  const normalizado = texto.includes('T') ? texto : texto.replace(' ', 'T');
  const ms = Date.parse(normalizado);
  if (Number.isNaN(ms) || ms <= 0) {
    return { ms: 0, iso: '' };
  }
  return { ms, iso: new Date(ms).toISOString() };
}

function escolherTimestampMaisRecente(a?: string, b?: string, fallback?: string): string {
  const pa = parseTimestampIsoMs(a);
  const pb = parseTimestampIsoMs(b);
  if (pa.ms >= pb.ms && pa.iso) return pa.iso;
  if (pb.iso) return pb.iso;
  return fallback || '';
}

function descobrirPastasBrain(): string[] {
  const dirs: string[] = [];
  const dataDir = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR?.trim();
  if (dataDir) {
    for (let d = dataDir; d !== dirname(d); d = dirname(d)) {
      if (basename(d) !== 'sidecar_data') continue;
      const candidate = join(dirname(d), 'brain');
      if (existsSync(candidate)) dirs.push(candidate);
      break;
    }
  }
  const geminiRoot = join(homedir(), '.gemini');
  if (existsSync(geminiRoot)) {
    try {
      for (const entry of readdirSync(geminiRoot)) {
        const candidate = join(geminiRoot, entry, 'brain');
        if (existsSync(candidate)) dirs.push(candidate);
      }
    } catch {
    }
  }
  return Array.from(new Set(dirs));
}

function desempacotarValorArg(valor: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const limpo = valor.trim();
  if (!limpo) return undefined;
  if (limpo.length >= 2 && limpo.startsWith('"') && limpo.endsWith('"')) {
    try {
      const parsed = JSON.parse(limpo);
      if (typeof parsed === 'string') {
        const interno = parsed.trim();
        return interno || undefined;
      }
    } catch {
      const semAspas = limpo.slice(1, -1).trim();
      return semAspas || undefined;
    }
  }
  return limpo;
}

function lerMapaInvokesDoPai(
  parentConvId: string,
  brainDirs: string[],
): Map<string, InfoInvokeSubagente> {
  const cid = parentConvId.trim();
  if (!REGEX_ID.test(cid)) return new Map();

  let caminhoLog = '';
  for (const raiz of brainDirs) {
    const cand = join(raiz, cid, '.system_generated', 'logs', 'transcript.jsonl');
    if (existsSync(cand)) {
      caminhoLog = cand;
      break;
    }
  }
  if (!caminhoLog) return new Map();

  let fd: number | undefined;
  try {
    fd = openSync(caminhoLog, 'r');
    const st = fstatSync(fd);
    const cached = cacheMapaInvokesPorPai.get(caminhoLog);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return cached.mapa;
    }
    if (st.size <= 0) return new Map();

    const inicio = Math.max(0, st.size - MAX_BYTES_CAUDA_PAI);
    const len = st.size - inicio;
    const buf = Buffer.allocUnsafe(len);
    const lidos = readSync(fd, buf, 0, len, inicio);
    let texto = buf.subarray(0, lidos).toString('utf8');
    if (inicio > 0) {
      const idx = texto.indexOf('\n');
      texto = idx >= 0 ? texto.slice(idx + 1) : '';
    }

    const mapa = new Map<string, InfoInvokeSubagente>();
    let pendentes: InfoInvokeSubagente[] = [];

    for (const linhaBruta of texto.split(/\r?\n/)) {
      if (
        !linhaBruta.includes('invoke_subagent') &&
        !linhaBruta.includes('conversationId') &&
        !linhaBruta.includes('PLANNER_RESPONSE')
      ) {
        continue;
      }
      let reg: RawTranscriptSub;
      try {
        reg = JSON.parse(linhaBruta) as RawTranscriptSub;
      } catch {
        continue;
      }

      if (reg.type === 'PLANNER_RESPONSE') {
        const novos: InfoInvokeSubagente[] = [];
        if (Array.isArray(reg.tool_calls)) {
          for (const tc of reg.tool_calls) {
            if (tc.name !== 'invoke_subagent') continue;
            const args = tc.args ?? tc.arguments ?? {};
            const role = desempacotarValorArg(args.Role);
            const model = desempacotarValorArg(args.Model);
            novos.push({
              ...(role ? { role } : {}),
              ...(model ? { model } : {}),
            });
          }
        }
        pendentes = novos;
        continue;
      }

      if (reg.type === 'GENERIC' && pendentes.length > 0 && typeof reg.content === 'string') {
        const encontrados: string[] = [];
        const vistosLinha = new Set<string>();
        REGEX_CONV_ID_RESULTADO.lastIndex = 0;
        let match: RegExpExecArray | null = null;
        while ((match = REGEX_CONV_ID_RESULTADO.exec(reg.content)) !== null) {
          const subId = match[1]?.trim();
          if (subId && !vistosLinha.has(subId)) {
            vistosLinha.add(subId);
            encontrados.push(subId);
          }
        }
        for (const subId of encontrados) {
          if (pendentes.length === 0) break;
          const info = pendentes.shift()!;
          mapa.set(subId, info);
        }
      }
    }

    cacheMapaInvokesPorPai.set(caminhoLog, { mtimeMs: st.mtimeMs, size: st.size, mapa });
    return mapa;
  } catch {
    return new Map();
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
      }
    }
  }
}

export function descobrirSubagentesPorPai(
  opcoes: OpcoesDescobertaSubagentes,
): Map<string, SubagenteConversa[]> {
  const resultado = new Map<string, SubagenteConversa[]>();
  const parentIds = Array.from(
    new Set(opcoes.parentIds.map(id => id.trim()).filter(id => Boolean(id))),
  );
  if (parentIds.length === 0) return resultado;

  const dbPath = opcoes.dbPath ?? caminhoDbAntigravityPadrao();
  if (!existsSync(dbPath)) return resultado;

  const agoraMs = opcoes.agoraMs ?? Date.now();
  const janelaRecenteMs = (opcoes.janelaRecenteHoras ?? 2) * 3_600_000;
  const limitePorPai = opcoes.limitePorPai ?? 6;
  const brainDirs =
    opcoes.brainDirs && opcoes.brainDirs.length > 0 ? opcoes.brainDirs : descobrirPastasBrain();

  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });

    const tabelas = new Set(
      (db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all() as Array<{ name: string }>).map(
        r => r.name,
      ),
    );
    if (!tabelas.has('conversation_summaries')) return resultado;

    const colunasResumo = new Set(
      (db.prepare(`PRAGMA table_info(conversation_summaries)`).all() as Array<{ name: string }>).map(
        r => r.name,
      ),
    );
    if (!colunasResumo.has('parent_conversation_id')) return resultado;

    const temAgentName = colunasResumo.has('agent_name');
    const temNotFullyIdle = colunasResumo.has('not_fully_idle');
    const temNestingDepth = colunasResumo.has('nesting_depth');

    let temFtsArchived = false;
    if (tabelas.has('conversations_fts')) {
      const colunasFts = new Set(
        (db.prepare(`PRAGMA table_info(conversations_fts)`).all() as Array<{ name: string }>).map(
          r => r.name,
        ),
      );
      temFtsArchived = colunasFts.has('archived') && colunasFts.has('conversation_id');
    }

    const campos = [
      'cs.conversation_id',
      'cs.parent_conversation_id',
      'cs.status',
      'cs.last_modified_time',
      'cs.killed',
      temAgentName ? 'cs.agent_name' : 'NULL AS agent_name',
      temNotFullyIdle ? 'cs.not_fully_idle' : '0 AS not_fully_idle',
      temNestingDepth ? 'cs.nesting_depth' : 'NULL AS nesting_depth',
    ].join(', ');

    const placeholders = parentIds.map(() => '?').join(',');
    const sql = temFtsArchived
      ? `SELECT ${campos}
         FROM conversation_summaries cs
         LEFT JOIN (
           SELECT conversation_id, MAX(archived) AS arch
           FROM conversations_fts
           GROUP BY conversation_id
         ) f ON f.conversation_id = cs.conversation_id
         WHERE cs.parent_conversation_id IN (${placeholders})
           AND (cs.killed IS NULL OR cs.killed = 0)
           AND COALESCE(f.arch, 0) = 0
         ORDER BY cs.last_modified_time DESC`
      : `SELECT ${campos}
         FROM conversation_summaries cs
         WHERE cs.parent_conversation_id IN (${placeholders})
           AND (cs.killed IS NULL OR cs.killed = 0)
         ORDER BY cs.last_modified_time DESC`;

    const linhas = db.prepare(sql).all(...parentIds) as unknown as LinhaSubagente[];
    const agrupados = new Map<
      string,
      Array<{ linha: LinhaSubagente; estado: 'RUNNING' | 'IDLE'; ms: number; iso: string }>
    >();

    for (const linha of linhas) {
      const subId = String(linha.conversation_id ?? '').trim();
      const paiId = String(linha.parent_conversation_id ?? '').trim();
      if (!subId || !paiId) continue;

      const statusUpper = String(linha.status ?? '').trim().toUpperCase();
      const rodando =
        statusUpper === 'CASCADE_RUN_STATUS_RUNNING' ||
        statusUpper === 'RUNNING' ||
        Number(linha.not_fully_idle) === 1;
      const estado: 'RUNNING' | 'IDLE' = rodando ? 'RUNNING' : 'IDLE';
      const { ms, iso } = parseTimestampIsoMs(linha.last_modified_time);
      const idadeMs = ms > 0 ? Math.max(0, agoraMs - ms) : Number.POSITIVE_INFINITY;

      if (estado !== 'RUNNING' && idadeMs > janelaRecenteMs) continue;

      const lista = agrupados.get(paiId) ?? [];
      lista.push({ linha, estado, ms, iso });
      agrupados.set(paiId, lista);
    }

    for (const [paiId, lista] of agrupados.entries()) {
      lista.sort((a, b) => {
        if (a.estado !== b.estado) return a.estado === 'RUNNING' ? -1 : 1;
        return b.ms - a.ms;
      });

      const mapaPai = lerMapaInvokesDoPai(paiId, brainDirs);
      const itens: SubagenteConversa[] = [];

      for (const entry of lista.slice(0, limitePorPai)) {
        const subId = String(entry.linha.conversation_id).trim();
        const tipoBruto = String(entry.linha.agent_name ?? '').trim();
        const tipoAgente = sanitizarTexto(tipoBruto || 'subagente', 48);
        const infoPai = mapaPai.get(subId);
        const tel = lerTelemetriaTranscriptConversa(subId, opcoes.brainDirs);
        const nomeBase = infoPai?.role || tipoBruto || subId.slice(0, 8);
        const modeloPai =
          infoPai?.model && infoPai.model.toLowerCase() !== 'inherit'
            ? formatarNomeModeloCurto(infoPai.model)
            : '';
        const modeloFinal = tel?.modelo || modeloPai || undefined;
        const ultimaAtividade = escolherTimestampMaisRecente(
          entry.iso,
          tel?.ultimaAtividade,
          new Date(agoraMs).toISOString(),
        );

        itens.push({
          conversationId: subId,
          parentConversationId: paiId,
          nome: sanitizarTexto(nomeBase, 80),
          tipoAgente,
          estado: entry.estado,
          ...(modeloFinal ? { modelo: modeloFinal } : {}),
          ...(tel?.atividadeAtual ? { atividadeAtual: tel.atividadeAtual } : {}),
          ultimaAtividade,
          ...(typeof entry.linha.nesting_depth === 'number'
            ? { nestingDepth: entry.linha.nesting_depth }
            : {}),
        });
      }

      if (itens.length > 0) {
        resultado.set(paiId, itens);
      }
    }
  } catch {
    return resultado;
  } finally {
    try {
      db?.close();
    } catch {
    }
  }

  return resultado;
}
