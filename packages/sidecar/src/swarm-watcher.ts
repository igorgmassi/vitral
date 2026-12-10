import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import {
  formatarNomeModeloCurto,
  horaCurta,
  sanitizarTexto,
  type EstadoWorkerSwarm,
  type SwarmEnxame,
  type SwarmGrupo,
  type SwarmMensagem,
  type SwarmWorker,
} from '@vitral/core';

const REGEX_ID = /^[0-9a-f-]{8,}$/i;
const MAX_BYTES_CAUDA = 32_768;
const LIMITE_ENXAMES_RECENTES = 24;
const LIMITE_MENSAGENS_BOARD = 20;

interface CacheEntrada<T> {
  mtimeMs: number;
  size: number;
  valor: T;
}

const cacheFoco = new Map<string, CacheEntrada<string>>();
const cacheBoard = new Map<string, CacheEntrada<SwarmMensagem[]>>();

interface RawMemberMeta {
  role?: string;
  phase?: string;
  desired_state?: string;
  killed?: boolean;
  wake_mode?: string;
  model?: string;
  workspace_mode?: string;
  workspace?: string;
  conversation_id?: string;
  updated_at?: string;
}

interface RawMembersFile {
  title?: string;
  members?: Record<string, RawMemberMeta>;
}

interface RawPlanGroup {
  title?: string;
  name?: string;
  items?: Array<{ status?: string; done?: boolean }>;
  tasks?: Array<{ status?: string; done?: boolean }>;
}

interface RawPlanFile {
  goal?: { title?: string; summary?: string };
  groups?: RawPlanGroup[];
}

interface RawBoardEntry {
  id?: string;
  ts?: string;
  created_at?: string;
  timestamp?: string;
  sender?: string;
  from?: string;
  author?: string;
  to?: string;
  recipient?: string;
  body?: string;
  text?: string;
  message?: string;
}

function descobrirPastasBrainPadrao(): string[] {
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

function lerJsonSeguro<T>(caminho: string, padrao: T): T {
  if (!existsSync(caminho)) return padrao;
  try {
    return JSON.parse(readFileSync(caminho, 'utf8')) as T;
  } catch {
    return padrao;
  }
}

function lerCaudaArquivo(caminho: string, maxBytes = MAX_BYTES_CAUDA): { texto: string; mtimeMs: number; size: number } | null {
  if (!existsSync(caminho)) return null;
  let fd: number | undefined;
  try {
    fd = openSync(caminho, 'r');
    const st = fstatSync(fd);
    const tamanho = st.size;
    if (tamanho <= 0) {
      return { texto: '', mtimeMs: st.mtimeMs, size: 0 };
    }
    const inicio = Math.max(0, tamanho - maxBytes);
    const len = tamanho - inicio;
    const buf = Buffer.allocUnsafe(len);
    const lidos = readSync(fd, buf, 0, len, inicio);
    let texto = buf.subarray(0, lidos).toString('utf8');
    if (inicio > 0) {
      const primeiraQuebra = texto.indexOf('\n');
      if (primeiraQuebra >= 0) {
        texto = texto.slice(primeiraQuebra + 1);
      }
    }
    return { texto, mtimeMs: st.mtimeMs, size: tamanho };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
      }
    }
  }
}

function mapearEstadoWorker(meta: RawMemberMeta): EstadoWorkerSwarm {
  const phase = String(meta.phase ?? '').toUpperCase();
  const desired = String(meta.desired_state ?? '').toUpperCase();
  if (meta.killed === true || phase === 'KILLED' || desired === 'KILLED') return 'killed';
  if (phase === 'STOPPED' || desired === 'STOPPED') return 'stopped';
  if (String(meta.wake_mode ?? '').toLowerCase() === 'working') return 'working';
  return 'waiting';
}

function lerFocoTranscript(brainDir: string, convId: string): string {
  if (!convId || !REGEX_ID.test(convId)) return '';
  const path = join(brainDir, convId, '.system_generated', 'logs', 'transcript.jsonl');
  if (!existsSync(path)) return '';
  try {
    const st = statSync(path);
    const hit = cacheFoco.get(path);
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) {
      return hit.valor;
    }
    const cauda = lerCaudaArquivo(path, MAX_BYTES_CAUDA);
    if (!cauda) return '';
    const linhas = cauda.texto.trim().split('\n');
    let encontrado = '';
    for (let i = linhas.length - 1; i >= 0; i -= 1) {
      const linha = linhas[i]?.trim();
      if (!linha) continue;
      try {
        const step = JSON.parse(linha) as { tool_calls?: Array<{ name?: string; args?: { focus?: string; toolSummary?: string } }> };
        const calls = Array.isArray(step.tool_calls) ? step.tool_calls : [];
        for (let j = calls.length - 1; j >= 0; j -= 1) {
          const tc = calls[j];
          if (tc?.name === 'update_focus' && tc.args?.focus) {
            encontrado = sanitizarTexto(tc.args.focus, 120);
            break;
          }
          if (tc?.args?.toolSummary) {
            encontrado = sanitizarTexto(tc.args.toolSummary, 120);
            break;
          }
        }
        if (encontrado) break;
      } catch {
      }
    }
    cacheFoco.set(path, { mtimeMs: cauda.mtimeMs, size: cauda.size, valor: encontrado });
    return encontrado;
  } catch {
    return '';
  }
}

function lerMensagensBoard(boardPath: string): SwarmMensagem[] {
  if (!existsSync(boardPath)) return [];
  try {
    const st = statSync(boardPath);
    const hit = cacheBoard.get(boardPath);
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) {
      return hit.valor;
    }
    const cauda = lerCaudaArquivo(boardPath, MAX_BYTES_CAUDA);
    if (!cauda) return [];
    const linhas = cauda.texto.trim().split('\n').slice(-LIMITE_MENSAGENS_BOARD);
    const msgs: SwarmMensagem[] = [];
    let idx = 1;
    for (const linha of linhas) {
      const s = linha.trim();
      if (!s) continue;
      try {
        const raw = JSON.parse(s) as RawBoardEntry;
        const textoBruto = raw.body ?? raw.text ?? raw.message ?? '';
        const texto = sanitizarTexto(textoBruto, 300);
        if (!texto) continue;
        const de = raw.sender ?? raw.from ?? raw.author ?? 'worker';
        const para = raw.to ?? raw.recipient ?? '@todos';
        const stamp = raw.created_at ?? raw.timestamp ?? raw.ts ?? '';
        msgs.push({
          id: raw.id ?? `SW-${idx}`,
          hora: horaCurta(stamp),
          de,
          para: para.startsWith('@') ? para : `@${para}`,
          texto,
        });
        idx += 1;
      } catch {
      }
    }
    const resultado = msgs.reverse();
    cacheBoard.set(boardPath, { mtimeMs: cauda.mtimeMs, size: cauda.size, valor: resultado });
    return resultado;
  } catch {
    return [];
  }
}

function extrairGrupos(plan: RawPlanFile | null): SwarmGrupo[] {
  if (!plan?.groups || !Array.isArray(plan.groups)) return [];
  return plan.groups.map(g => {
    const items = g.items ?? g.tasks ?? [];
    const total = items.length || 1;
    const feito = items.filter(it => it.done === true || String(it.status ?? '').toLowerCase() === 'done').length;
    return {
      nome: sanitizarTexto(g.title ?? g.name ?? 'Grupo', 80),
      feito,
      total,
    };
  });
}

export function descobrirSwarmsAtivos(opcoes?: {
  brainDirs?: string[];
  vinculosPorConvId?: Map<string, { projetoSlug?: string | null; timeId: string; ordemId: string | null }>;
}): SwarmEnxame[] {
  const dirs = opcoes?.brainDirs ?? descobrirPastasBrainPadrao();
  const candidatos: Array<{ brainDir: string; convId: string; membersPath: string; swarmDir: string; mtimeMs: number }> = [];

  for (const brainDir of dirs) {
    if (!existsSync(brainDir)) continue;
    let convs: string[] = [];
    try {
      convs = readdirSync(brainDir);
    } catch {
      continue;
    }
    for (const convId of convs) {
      if (!REGEX_ID.test(convId)) continue;
      const swarmDir = join(brainDir, convId, '.system_generated', 'swarm');
      const membersPath = join(swarmDir, 'members.json');
      if (!existsSync(membersPath)) continue;
      try {
        const st = statSync(membersPath);
        candidatos.push({ brainDir, convId, membersPath, swarmDir, mtimeMs: st.mtimeMs });
      } catch {
      }
    }
  }

  candidatos.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const vinculados = opcoes?.vinculosPorConvId
    ? candidatos.filter(c => opcoes.vinculosPorConvId!.has(c.convId))
    : [];
  const naoVinculados = opcoes?.vinculosPorConvId
    ? candidatos.filter(c => !opcoes.vinculosPorConvId!.has(c.convId))
    : candidatos;
  const selecionados = [
    ...vinculados,
    ...naoVinculados.slice(0, Math.max(0, LIMITE_ENXAMES_RECENTES - vinculados.length)),
  ];
  const enxames: SwarmEnxame[] = [];

  for (const cand of selecionados) {
    const roster = lerJsonSeguro<RawMembersFile | null>(cand.membersPath, null);
    if (!roster?.members) continue;
    const plan = lerJsonSeguro<RawPlanFile | null>(join(cand.swarmDir, 'plan.json'), null);
    const boardPath = join(cand.swarmDir, 'board.jsonl');

    const entradasMembros = Object.entries(roster.members).filter(
      ([nome, meta]) => meta?.role !== 'coordinator' && !/^(coordinator|monitor|narrator)(?:-\d+)?$/i.test(nome),
    );
    if (entradasMembros.length === 0) continue;

    let working = 0;
    let waiting = 0;
    for (const [, meta] of entradasMembros) {
      const st = mapearEstadoWorker(meta);
      if (st === 'working') working += 1;
      else if (st === 'waiting') waiting += 1;
    }
    const situacao = working > 0 ? 'ativo' : waiting > 0 ? 'aguardando' : 'encerrado';

    const workers: SwarmWorker[] = [];
    for (const [nome, meta] of entradasMembros) {
      const estado = mapearEstadoWorker(meta);
      const workerConvId = meta.conversation_id ?? '';
      const lerFoco = situacao !== 'encerrado' && (estado === 'working' || estado === 'waiting');
      const foco = (lerFoco ? lerFocoTranscript(cand.brainDir, workerConvId) : '') || `Estado atual: ${estado}`;
      const rawModelo = meta.model ?? 'inherit';
      workers.push({
        id: nome,
        papel: meta.role ?? 'worker',
        estado,
        workspace: meta.workspace_mode ?? meta.workspace ?? 'inherit',
        modelo: rawModelo,
        modeloCurto:
          rawModelo === 'inherit' ? 'inherit' : formatarNomeModeloCurto(rawModelo),
        foco,
        conversationId: workerConvId,
        ultimaAtividade: meta.updated_at ? horaCurta(meta.updated_at) : 'agora',
      });
    }

    const vinculo = opcoes?.vinculosPorConvId?.get(cand.convId);
    const titulo = sanitizarTexto(roster.title ?? plan?.goal?.title ?? `Enxame ${cand.convId.slice(0, 8)}`, 120);
    const objetivo = sanitizarTexto(plan?.goal?.summary ?? plan?.goal?.title ?? 'Coordenação paralela via /swarm', 200);

    enxames.push({
      id: cand.convId,
      titulo,
      objetivo,
      situacao,
      projetoSlug: vinculo?.projetoSlug ?? null,
      timeIdVinculado: vinculo?.timeId ?? null,
      ordemIdVinculada: vinculo?.ordemId ?? null,
      atualizadoEm: cand.mtimeMs ? new Date(cand.mtimeMs).toISOString() : new Date().toISOString(),
      grupos: extrairGrupos(plan),
      workers,
      quadro: lerMensagensBoard(boardPath),
    });
  }

  return enxames.sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
}
