import {
  closeSync,
  existsSync,
  fstatSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  statSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import {
  formatarNomeModeloCurto,
  horaCurta,
  sanitizarTexto,
  type ConsumoTokensNo,
  type EstadoWorkerSwarm,
  type NoEquipe,
  type PassoConversaRecente,
  type SubagenteConversa,
  type SwarmEnxame,
  type SwarmGrupo,
  type SwarmWorker,
} from '@vitral/core';

export interface ProjetoParaDescobertaClaude {
  slug: string;
  caminhoRaiz?: string;
  caminhosRepos: string[];
  versaoRegras: string;
}

export interface OpcoesDescobertaClaude {
  projetos: ProjetoParaDescobertaClaude[];
  claudeDir?: string;
  agoraMs?: number;
  janelaRunningMs?: number;
  janelaRecenteHoras?: number;
  janelaSubagentesHoras?: number;
  limiteSessoesPorProjeto?: number;
  limiteSubagentesPorPai?: number;
}

export interface ResultadoDescobertaClaude {
  sessoesPorProjeto: Map<string, NoEquipe[]>;
  subagentesPorSessao: Map<string, SubagenteConversa[]>;
  swarms: SwarmEnxame[];
}

interface RawClaudeUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}

interface RawClaudeContentBlock {
  type?: string;
  name?: string;
}

interface RawClaudeEntry {
  type?: string;
  subtype?: string;
  sessionId?: string;
  cwd?: string;
  slug?: string;
  gitBranch?: string;
  timestamp?: string;
  isSidechain?: boolean;
  message?: {
    id?: string;
    role?: string;
    model?: string;
    stop_reason?: string | null;
    content?: RawClaudeContentBlock[] | string;
    usage?: RawClaudeUsage;
  };
}

interface ResumoJsonlClaude {
  sessionId: string;
  cwd: string;
  slug: string;
  gitBranch: string;
  modelo: string;
  ultimaDataIso: string;
  emExecucaoSemConclusao: boolean;
  atividadeAtual: string;
  tokens?: ConsumoTokensNo;
  ultimosPassos: PassoConversaRecente[];
}

interface CacheResumoJsonl {
  mtimeMs: number;
  size: number;
  dataDia: string;
  valor: ResumoJsonlClaude;
}

interface RawTeamMember {
  agentId?: string;
  name?: string;
  agentType?: string;
  model?: string;
  cwd?: string;
  joinedAt?: number | string;
  status?: string;
  active?: boolean;
  isActive?: boolean;
}

interface RawTeamConfig {
  name?: string;
  description?: string;
  createdAt?: number | string;
  leadSessionId?: string;
  cwd?: string;
  members?: RawTeamMember[] | Record<string, RawTeamMember>;
}

interface RawTaskFile {
  id?: string;
  subject?: string;
  status?: string;
  owner?: string;
  activeForm?: string;
}

interface RawSubagentMeta {
  agentType?: string;
  description?: string;
}

const MAX_BYTES_CABECALHO = 64 * 1024;
const MAX_BYTES_COMPLETO = 12 * 1024 * 1024;
const MAX_BYTES_CAUDA = 4 * 1024 * 1024;
const JANELA_RUNNING_PADRAO_MS = 90_000;
const REGEX_NOME_SEGURO = /^[a-zA-Z0-9._-]+$/;

const cacheSessoesJsonl = new Map<string, CacheResumoJsonl>();
const cacheJson = new Map<string, { mtimeMs: number; size: number; valor: unknown }>();

function formatarDataLocalIso(d: Date): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function normalizarCaminhoComparacao(raw: string): string {
  let texto = String(raw ?? '').trim();
  if (!texto) return '';
  if (texto.startsWith('file://')) {
    try {
      texto = decodeURIComponent(new URL(texto).pathname);
    } catch {
      texto = texto.replace(/^file:\/\//i, '');
    }
  }
  texto = texto.replace(/^\/([a-zA-Z]:)/, '$1').replace(/\\/g, '/').replace(/\/+$/, '');
  return texto.toLowerCase();
}

function construirMapaCaminhos(projetos: ProjetoParaDescobertaClaude[]): Map<string, string[]> {
  const mapa = new Map<string, string[]>();
  for (const proj of projetos) {
    const lista = new Set<string>();
    if (proj.caminhoRaiz) {
      const n = normalizarCaminhoComparacao(proj.caminhoRaiz);
      if (n) lista.add(n);
    }
    for (const c of proj.caminhosRepos) {
      const n = normalizarCaminhoComparacao(c);
      if (n) lista.add(n);
    }
    mapa.set(proj.slug, Array.from(lista));
  }
  return mapa;
}

function casarProjetoPorCwd(cwdRaw: string, caminhosPorSlug: Map<string, string[]>): string | null {
  const cwdNorm = normalizarCaminhoComparacao(cwdRaw);
  if (!cwdNorm) return null;
  let melhorSlug: string | null = null;
  let melhorLen = -1;
  for (const [slug, alvos] of caminhosPorSlug.entries()) {
    for (const alvo of alvos) {
      if (cwdNorm === alvo || cwdNorm.startsWith(`${alvo}/`)) {
        if (alvo.length > melhorLen) {
          melhorLen = alvo.length;
          melhorSlug = slug;
        }
      }
    }
  }
  return melhorSlug;
}

export function normalizarModeloClaude(modeloBruto: string): string {
  const limpo = String(modeloBruto ?? '').trim();
  if (!limpo) return '';
  const lower = limpo.toLowerCase();
  if (lower.includes('opus')) return 'Claude Opus';
  if (lower.includes('sonnet')) return 'Claude Sonnet';
  if (lower.includes('haiku')) return 'Claude Haiku';
  if (lower.startsWith('claude')) return 'Claude';
  return formatarNomeModeloCurto(limpo);
}

function extrairNomesTools(content: RawClaudeContentBlock[] | string | undefined): string[] {
  if (!Array.isArray(content)) return [];
  const nomes: string[] = [];
  for (const blk of content) {
    if (blk && blk.type === 'tool_use' && typeof blk.name === 'string' && blk.name.trim()) {
      nomes.push(sanitizarTexto(blk.name.trim(), 48));
    }
  }
  return nomes;
}

function lerResumoJsonlClaude(caminho: string, fallbackId: string): ResumoJsonlClaude | null {
  let fd: number | undefined;
  try {
    fd = openSync(caminho, 'r');
    const st = fstatSync(fd);
    const hojeLocal = formatarDataLocalIso(new Date());
    const cached = cacheSessoesJsonl.get(caminho);
    if (
      cached &&
      cached.mtimeMs === st.mtimeMs &&
      cached.size === st.size &&
      cached.dataDia === hojeLocal
    ) {
      return cached.valor;
    }
    if (st.size <= 0) return null;

    let sessionId = fallbackId;
    let cwd = '';
    let slug = '';
    let gitBranch = '';

    const tamanho = st.size;
    const inicio = Math.max(0, tamanho - (tamanho <= MAX_BYTES_COMPLETO ? tamanho : MAX_BYTES_CAUDA));

    if (inicio > 0) {
      const headLen = Math.min(MAX_BYTES_CABECALHO, tamanho);
      const bufHead = Buffer.allocUnsafe(headLen);
      const lidosHead = readSync(fd, bufHead, 0, headLen, 0);
      const textoHead = bufHead.subarray(0, lidosHead).toString('utf8');
      for (const linha of textoHead.split(/\r?\n/)) {
        const limpo = linha.trim();
        if (!limpo) continue;
        try {
          const reg = JSON.parse(limpo) as RawClaudeEntry;
          if (!cwd && typeof reg.cwd === 'string' && reg.cwd.trim()) cwd = reg.cwd.trim();
          if (!slug && typeof reg.slug === 'string' && reg.slug.trim()) slug = reg.slug.trim();
          if (!gitBranch && typeof reg.gitBranch === 'string' && reg.gitBranch.trim()) {
            gitBranch = reg.gitBranch.trim();
          }
          if (typeof reg.sessionId === 'string' && reg.sessionId.trim()) {
            sessionId = reg.sessionId.trim();
          }
          if (cwd && slug && gitBranch) break;
        } catch {
        }
      }
    }

    const len = tamanho - inicio;
    const buf = Buffer.allocUnsafe(len);
    const lidos = readSync(fd, buf, 0, len, inicio);
    let texto = buf.subarray(0, lidos).toString('utf8');
    if (inicio > 0) {
      const idx = texto.indexOf('\n');
      texto = idx >= 0 ? texto.slice(idx + 1) : '';
    }

    let modelo = '';
    let ultimaDataIso = '';
    let emExecucaoSemConclusao = false;
    let atividadeAtual = '';
    const ultimosPassos: PassoConversaRecente[] = [];

    const usoPorMsgId = new Map<
      string,
      { inp: number; out: number; cacheRead: number; ts: string }
    >();
    let seqSemId = 0;

    const linhas = texto.split(/\r?\n/);
    for (const linhaBruta of linhas) {
      const linha = linhaBruta.trim();
      if (!linha) continue;
      let reg: RawClaudeEntry;
      try {
        reg = JSON.parse(linha) as RawClaudeEntry;
      } catch {
        continue;
      }

      if (typeof reg.cwd === 'string' && reg.cwd.trim()) cwd = reg.cwd.trim();
      if (typeof reg.slug === 'string' && reg.slug.trim()) slug = reg.slug.trim();
      if (typeof reg.gitBranch === 'string' && reg.gitBranch.trim()) gitBranch = reg.gitBranch.trim();
      if (typeof reg.sessionId === 'string' && reg.sessionId.trim()) sessionId = reg.sessionId.trim();
      if (typeof reg.timestamp === 'string' && reg.timestamp.trim()) {
        const ms = Date.parse(reg.timestamp);
        if (!Number.isNaN(ms) && ms > 0) {
          const iso = new Date(ms).toISOString();
          if (!ultimaDataIso || iso.localeCompare(ultimaDataIso) > 0) {
            ultimaDataIso = iso;
          }
        }
      }

      const tipo = String(reg.type ?? '');
      if (tipo === 'user') {
        emExecucaoSemConclusao = true;
        if (!atividadeAtual) atividadeAtual = 'Processando solicitação...';
      } else if (tipo === 'progress') {
        emExecucaoSemConclusao = true;
      } else if (tipo === 'system') {
        if (reg.subtype === 'turn_duration') {
          emExecucaoSemConclusao = false;
        }
      } else if (tipo === 'assistant' && reg.message) {
        const m = reg.message;
        if (typeof m.model === 'string' && m.model.trim()) {
          modelo = normalizarModeloClaude(m.model);
        }
        const tools = extrairNomesTools(m.content);
        const stopReason = m.stop_reason;
        const temConclusao =
          tools.length === 0 &&
          (stopReason === 'end_turn' || stopReason === 'stop_sequence' || stopReason === 'max_tokens');
        emExecucaoSemConclusao = !temConclusao;

        if (m.usage && typeof m.usage === 'object') {
          const u = m.usage;
          const inpRaw = typeof u.input_tokens === 'number' && u.input_tokens > 0 ? u.input_tokens : 0;
          const cacheCreate =
            typeof u.cache_creation_input_tokens === 'number' && u.cache_creation_input_tokens > 0
              ? u.cache_creation_input_tokens
              : 0;
          const out = typeof u.output_tokens === 'number' && u.output_tokens > 0 ? u.output_tokens : 0;
          const cacheRead =
            typeof u.cache_read_input_tokens === 'number' && u.cache_read_input_tokens > 0
              ? u.cache_read_input_tokens
              : 0;
          const inp = inpRaw + cacheCreate;
          if (inp > 0 || out > 0 || cacheRead > 0) {
            const chaveMsg =
              typeof m.id === 'string' && m.id.trim() ? m.id.trim() : `__anon_${seqSemId++}`;
            usoPorMsgId.set(chaveMsg, {
              inp,
              out,
              cacheRead,
              ts: typeof reg.timestamp === 'string' ? reg.timestamp : st.mtime.toISOString(),
            });
          }
        }

        const horaPasso = typeof reg.timestamp === 'string' && reg.timestamp ? reg.timestamp : st.mtime.toISOString();
        if (tools.length > 0) {
          const resumoTools =
            tools.length === 1
              ? sanitizarTexto(`Executando ${tools[0]}`, 120)
              : sanitizarTexto(`Ferramentas: ${tools.slice(0, 3).join(', ')}`, 120);
          atividadeAtual = resumoTools;
          ultimosPassos.push({
            hora: horaPasso,
            tipo: 'ferramenta',
            texto: resumoTools,
          });
        } else if (temConclusao) {
          atividadeAtual = 'Aguardando próxima instrução';
          ultimosPassos.push({
            hora: horaPasso,
            tipo: 'resposta',
            texto: 'Resposta concluída',
          });
        } else {
          atividadeAtual = 'Gerando resposta...';
        }
      }
    }

    let entradaTotal = 0;
    let saidaTotal = 0;
    let cacheLeituraTotal = 0;
    let turnosTotal = 0;
    let entradaHoje = 0;
    let saidaHoje = 0;
    let cacheLeituraHoje = 0;
    let turnosHoje = 0;

    for (const item of usoPorMsgId.values()) {
      entradaTotal += item.inp;
      saidaTotal += item.out;
      cacheLeituraTotal += item.cacheRead;
      turnosTotal += 1;
      const dt = new Date(item.ts);
      if (!Number.isNaN(dt.getTime()) && formatarDataLocalIso(dt) === hojeLocal) {
        entradaHoje += item.inp;
        saidaHoje += item.out;
        cacheLeituraHoje += item.cacheRead;
        turnosHoje += 1;
      }
    }

    const baseCache = entradaTotal + cacheLeituraTotal;
    const taxaCachePct = baseCache > 0 ? Math.round((cacheLeituraTotal / baseCache) * 100) : 0;

    const mtimeIso = st.mtime.toISOString();
    const valor: ResumoJsonlClaude = {
      sessionId,
      cwd,
      slug,
      gitBranch,
      modelo,
      ultimaDataIso:
        ultimaDataIso && ultimaDataIso.localeCompare(mtimeIso) > 0 ? ultimaDataIso : mtimeIso,
      emExecucaoSemConclusao,
      atividadeAtual: atividadeAtual || 'Sessão ativa',
      ...(turnosTotal > 0
        ? {
            tokens: {
              entradaTotal,
              saidaTotal,
              cacheLeituraTotal,
              turnosTotal,
              entradaHoje,
              saidaHoje,
              cacheLeituraHoje,
              turnosHoje,
              taxaCachePct,
            },
          }
        : {}),
      ultimosPassos: ultimosPassos.slice(-6).reverse(),
    };

    cacheSessoesJsonl.set(caminho, { mtimeMs: st.mtimeMs, size: st.size, dataDia: hojeLocal, valor });
    return valor;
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

function lerJsonCacheado<T>(caminho: string): T | null {
  if (!existsSync(caminho)) return null;
  try {
    const st = statSync(caminho);
    const cached = cacheJson.get(caminho);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return cached.valor as T;
    }
    const parsed = JSON.parse(readFileSync(caminho, 'utf8')) as T;
    cacheJson.set(caminho, { mtimeMs: st.mtimeMs, size: st.size, valor: parsed });
    return parsed;
  } catch {
    return null;
  }
}

function descobrirSubagentesSessaoClaude(
  pastaSessao: string,
  parentConversationId: string,
  agoraMs: number,
  janelaRunningMs: number,
  janelaSubagentesMs: number,
  limitePorPai: number,
): SubagenteConversa[] {
  const dirSubs = join(pastaSessao, 'subagents');
  if (!existsSync(dirSubs)) return [];
  let entradas: string[] = [];
  try {
    entradas = readdirSync(dirSubs);
  } catch {
    return [];
  }

  const candidatos: Array<{ sub: SubagenteConversa; ms: number }> = [];
  for (const nomeArq of entradas) {
    if (!nomeArq.startsWith('agent-') || !nomeArq.endsWith('.jsonl')) continue;
    const caminhoSub = join(dirSubs, nomeArq);
    let st;
    try {
      st = statSync(caminhoSub);
      if (!st.isFile()) continue;
    } catch {
      continue;
    }

    const agentId = nomeArq.slice(0, -'.jsonl'.length);
    const resumo = lerResumoJsonlClaude(caminhoSub, agentId);
    if (!resumo) continue;

    const idadeMs = Math.max(0, agoraMs - st.mtimeMs);
    const rodando = idadeMs < janelaRunningMs && resumo.emExecucaoSemConclusao;
    if (!rodando && idadeMs > janelaSubagentesMs) continue;

    const metaPath = join(dirSubs, `${agentId}.meta.json`);
    const meta = lerJsonCacheado<RawSubagentMeta>(metaPath);
    const tipoBruto = meta?.agentType || resumo.slug || 'claude-subagent';
    const nomeBruto = meta?.agentType || meta?.description || agentId.replace(/^agent-/, 'sub-');
    const ultimaMs = Date.parse(resumo.ultimaDataIso) || st.mtimeMs;

    candidatos.push({
      ms: ultimaMs,
      sub: {
        conversationId: `claude-sub:${parentConversationId}:${agentId}`,
        parentConversationId,
        nome: sanitizarTexto(nomeBruto, 80),
        tipoAgente: sanitizarTexto(tipoBruto, 48),
        estado: rodando ? 'RUNNING' : 'IDLE',
        ...(resumo.modelo ? { modelo: resumo.modelo } : {}),
        ...(resumo.atividadeAtual ? { atividadeAtual: resumo.atividadeAtual } : {}),
        ultimaAtividade: resumo.ultimaDataIso,
        nestingDepth: 1,
      },
    });
  }

  candidatos.sort((a, b) => {
    if (a.sub.estado !== b.sub.estado) return a.sub.estado === 'RUNNING' ? -1 : 1;
    return b.ms - a.ms;
  });

  return candidatos.slice(0, limitePorPai).map(c => c.sub);
}

function normalizarMembrosTeam(raw: RawTeamConfig['members']): RawTeamMember[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    return Object.entries(raw).map(([chave, meta]) => ({
      ...meta,
      name: meta?.name || chave,
      agentId: meta?.agentId || chave,
    }));
  }
  return [];
}

function lerTarefasTeam(dirTasks: string): { tasks: RawTaskFile[]; maxMtimeMs: number } {
  if (!existsSync(dirTasks)) return { tasks: [], maxMtimeMs: 0 };
  let arquivos: string[] = [];
  try {
    arquivos = readdirSync(dirTasks);
  } catch {
    return { tasks: [], maxMtimeMs: 0 };
  }
  const tasks: RawTaskFile[] = [];
  let maxMtimeMs = 0;
  for (const arq of arquivos) {
    if (!arq.endsWith('.json')) continue;
    const caminho = join(dirTasks, arq);
    try {
      const st = statSync(caminho);
      if (!st.isFile()) continue;
      if (st.mtimeMs > maxMtimeMs) maxMtimeMs = st.mtimeMs;
      const parsed = lerJsonCacheado<RawTaskFile>(caminho);
      if (parsed && parsed.status !== 'deleted') {
        tasks.push(parsed);
      }
    } catch {
    }
  }
  return { tasks, maxMtimeMs };
}

function descobrirSwarmsClaude(
  claudeDir: string,
  caminhosPorSlug: Map<string, string[]>,
  slugPorSessionId: Map<string, string>,
  nodeIdPorSessionId: Map<string, string>,
): SwarmEnxame[] {
  const teamsDir = join(claudeDir, 'teams');
  if (!existsSync(teamsDir)) return [];

  let pastas: string[] = [];
  try {
    pastas = readdirSync(teamsDir);
  } catch {
    return [];
  }

  const enxames: SwarmEnxame[] = [];
  for (const nomePasta of pastas) {
    if (!REGEX_NOME_SEGURO.test(nomePasta)) continue;
    const configPath = join(teamsDir, nomePasta, 'config.json');
    if (!existsSync(configPath)) continue;

    let stCfg;
    try {
      stCfg = statSync(configPath);
      if (!stCfg.isFile()) continue;
    } catch {
      continue;
    }

    const config = lerJsonCacheado<RawTeamConfig>(configPath);
    if (!config) continue;

    const membrosTodos = normalizarMembrosTeam(config.members);
    if (membrosTodos.length === 0) continue;

    let projetoSlug: string | null = null;
    if (config.cwd) {
      projetoSlug = casarProjetoPorCwd(config.cwd, caminhosPorSlug);
    }
    if (!projetoSlug && config.leadSessionId) {
      projetoSlug = slugPorSessionId.get(config.leadSessionId) ?? null;
    }
    if (!projetoSlug) {
      for (const m of membrosTodos) {
        if (m.cwd) {
          const match = casarProjetoPorCwd(m.cwd, caminhosPorSlug);
          if (match) {
            projetoSlug = match;
            break;
          }
        }
      }
    }
    if (!projetoSlug) continue;

    const dirTasksPrimario = join(claudeDir, 'tasks', nomePasta);
    const nomeTeamSeguro = config.name && REGEX_NOME_SEGURO.test(config.name) ? config.name : '';
    const dirTasksAlt =
      nomeTeamSeguro && nomeTeamSeguro !== nomePasta ? join(claudeDir, 'tasks', nomeTeamSeguro) : '';
    const infoTasks = existsSync(dirTasksPrimario)
      ? lerTarefasTeam(dirTasksPrimario)
      : dirTasksAlt
        ? lerTarefasTeam(dirTasksAlt)
        : { tasks: [], maxMtimeMs: 0 };

    const semLead = membrosTodos.filter(
      m => !/^(team-lead|coordinator)$/i.test(String(m.agentType ?? m.name ?? '')),
    );
    const membrosExibidos = semLead.length > 0 ? semLead : membrosTodos;

    const workers: SwarmWorker[] = [];
    let working = 0;
    let waiting = 0;

    for (const m of membrosExibidos) {
      const idBruto = String(m.name || m.agentId || 'worker').trim();
      const idWorker = sanitizarTexto(idBruto, 48);
      const taskAtiva = infoTasks.tasks.find(
        t =>
          t.status === 'in_progress' &&
          t.owner &&
          (t.owner.toLowerCase() === idBruto.toLowerCase() ||
            (m.agentId && t.owner.toLowerCase() === m.agentId.toLowerCase())),
      );
      const statusRaw = String(m.status ?? '').toLowerCase();
      let estado: EstadoWorkerSwarm = 'waiting';
      if (statusRaw === 'killed') estado = 'killed';
      else if (statusRaw === 'stopped' || statusRaw === 'shutdown') estado = 'stopped';
      else if (
        statusRaw === 'working' ||
        statusRaw === 'active' ||
        statusRaw === 'running' ||
        m.active === true ||
        m.isActive === true ||
        Boolean(taskAtiva)
      ) {
        estado = 'working';
      }

      if (estado === 'working') working += 1;
      else if (estado === 'waiting') waiting += 1;

      const modeloNorm = m.model ? normalizarModeloClaude(m.model) : 'Claude';
      const focoRaw = taskAtiva?.activeForm || taskAtiva?.subject || `Estado atual: ${estado}`;

      workers.push({
        id: idWorker,
        papel: sanitizarTexto(m.agentType || 'worker', 48),
        estado,
        workspace: 'inherit',
        modelo: modeloNorm,
        modeloCurto: modeloNorm,
        foco: sanitizarTexto(focoRaw, 120),
        conversationId: `claude-team:${nomePasta}:${idWorker}`,
        ultimaAtividade: m.joinedAt ? horaCurta(new Date(m.joinedAt).toISOString()) : 'agora',
      });
    }

    const totalTasks = infoTasks.tasks.length;
    const feitasTasks = infoTasks.tasks.filter(t => t.status === 'completed').length;
    const grupos: SwarmGrupo[] =
      totalTasks > 0 ? [{ nome: 'Tasks', feito: feitasTasks, total: totalTasks }] : [];

    const atualizadoMs = Math.max(stCfg.mtimeMs, infoTasks.maxMtimeMs);
    const situacao = working > 0 ? 'ativo' : waiting > 0 ? 'aguardando' : 'encerrado';
    const timeIdVinculado = config.leadSessionId
      ? nodeIdPorSessionId.get(config.leadSessionId) ?? null
      : null;

    enxames.push({
      id: `claude-team:${nomePasta}`,
      titulo: sanitizarTexto(config.name || nomePasta, 120),
      objetivo: sanitizarTexto(config.description || 'Agent Team Claude Code', 200),
      situacao,
      projetoSlug,
      timeIdVinculado,
      ordemIdVinculada: null,
      atualizadoEm: new Date(atualizadoMs).toISOString(),
      grupos,
      workers,
      quadro: [],
    });
  }

  return enxames.sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
}

function gerarIdNoClaude(sessionId: string, idsUsados: Set<string>): string {
  const curto = sessionId.toLowerCase().replace(/[^a-z0-9_-]+/g, '').slice(0, 8) || 'sessao';
  const base = `claude-${curto}`;
  if (!idsUsados.has(base)) {
    idsUsados.add(base);
    return base;
  }
  let idx = 2;
  while (idsUsados.has(`${base}-${idx}`)) idx += 1;
  const finalId = `${base}-${idx}`;
  idsUsados.add(finalId);
  return finalId;
}

export function descobrirAmbienteClaude(opcoes: OpcoesDescobertaClaude): ResultadoDescobertaClaude {
  const sessoesPorProjeto = new Map<string, NoEquipe[]>();
  const subagentesPorSessao = new Map<string, SubagenteConversa[]>();
  for (const proj of opcoes.projetos) {
    sessoesPorProjeto.set(proj.slug, []);
  }
  if (opcoes.projetos.length === 0) {
    return { sessoesPorProjeto, subagentesPorSessao, swarms: [] };
  }

  const claudeDir = opcoes.claudeDir ?? join(homedir(), '.claude');
  if (!existsSync(claudeDir)) {
    return { sessoesPorProjeto, subagentesPorSessao, swarms: [] };
  }

  const agoraMs = opcoes.agoraMs ?? Date.now();
  const janelaRunningMs = opcoes.janelaRunningMs ?? JANELA_RUNNING_PADRAO_MS;
  const janelaRecenteMs = (opcoes.janelaRecenteHoras ?? 24) * 3_600_000;
  const janelaSubagentesMs = (opcoes.janelaSubagentesHoras ?? 2) * 3_600_000;
  const limiteSessoes = opcoes.limiteSessoesPorProjeto ?? 8;
  const limiteSubs = opcoes.limiteSubagentesPorPai ?? 6;

  const caminhosPorSlug = construirMapaCaminhos(opcoes.projetos);
  const versaoPorSlug = new Map(opcoes.projetos.map(p => [p.slug, p.versaoRegras]));

  const slugPorSessionId = new Map<string, string>();
  const nodeIdPorSessionId = new Map<string, string>();

  const candidatosPorSlug = new Map<
    string,
    Array<{
      resumo: ResumoJsonlClaude;
      pastaSessao: string;
      rodando: boolean;
      mtimeMs: number;
      ultimaMs: number;
    }>
  >();

  const projectsDir = join(claudeDir, 'projects');
  if (existsSync(projectsDir)) {
    let dirsProjeto: string[] = [];
    try {
      dirsProjeto = readdirSync(projectsDir);
    } catch {
      dirsProjeto = [];
    }

    for (const dirNome of dirsProjeto) {
      const dirFull = join(projectsDir, dirNome);
      let itens: string[] = [];
      try {
        if (!statSync(dirFull).isDirectory()) continue;
        itens = readdirSync(dirFull);
      } catch {
        continue;
      }

      for (const arq of itens) {
        if (!arq.endsWith('.jsonl')) continue;
        const arqFull = join(dirFull, arq);
        let st;
        try {
          st = statSync(arqFull);
          if (!st.isFile()) continue;
        } catch {
          continue;
        }

        const baseId = arq.slice(0, -'.jsonl'.length);
        const resumo = lerResumoJsonlClaude(arqFull, baseId);
        if (!resumo || !resumo.cwd) continue;

        const slugProj = casarProjetoPorCwd(resumo.cwd, caminhosPorSlug);
        if (!slugProj) continue;

        const idadeMs = Math.max(0, agoraMs - st.mtimeMs);
        const rodando = idadeMs < janelaRunningMs && resumo.emExecucaoSemConclusao;
        if (!rodando && idadeMs > janelaRecenteMs) continue;

        const lista = candidatosPorSlug.get(slugProj) ?? [];
        lista.push({
          resumo,
          pastaSessao: join(dirFull, baseId),
          rodando,
          mtimeMs: st.mtimeMs,
          ultimaMs: Date.parse(resumo.ultimaDataIso) || st.mtimeMs,
        });
        candidatosPorSlug.set(slugProj, lista);
      }
    }
  }

  for (const [slugProj, lista] of candidatosPorSlug.entries()) {
    lista.sort((a, b) => {
      if (a.rodando !== b.rodando) return a.rodando ? -1 : 1;
      return b.ultimaMs - a.ultimaMs;
    });

    const idsUsados = new Set<string>();
    const nos: NoEquipe[] = [];
    const versaoRegras = versaoPorSlug.get(slugProj) ?? 'v1';

    for (const item of lista.slice(0, limiteSessoes)) {
      const { resumo, pastaSessao, rodando } = item;
      const noId = gerarIdNoClaude(resumo.sessionId, idsUsados);
      const convId = `claude:${resumo.sessionId}`;
      const rotuloCurto = resumo.slug || resumo.gitBranch || resumo.sessionId.slice(0, 8);
      const nome = sanitizarTexto(`Claude · ${rotuloCurto}`, 80);

      slugPorSessionId.set(resumo.sessionId, slugProj);
      nodeIdPorSessionId.set(resumo.sessionId, noId);

      const subs = descobrirSubagentesSessaoClaude(
        pastaSessao,
        convId,
        agoraMs,
        janelaRunningMs,
        janelaSubagentesMs,
        limiteSubs,
      );
      if (subs.length > 0) {
        subagentesPorSessao.set(convId, subs);
      }

      nos.push({
        id: noId,
        tipo: 'temporario',
        temporario: true,
        origemDescoberta: 'claude-code',
        nome,
        papel: 'Sessão Claude Code (descoberta automática)',
        prefixoWorktree: 'claude',
        estado: rodando ? 'RUNNING' : 'IDLE',
        modelo: resumo.modelo || 'Claude',
        complexidade: 'media',
        ordemAtual: null,
        faseAtual: rodando ? 'em andamento' : 'claude-code',
        worktree: resumo.gitBranch ? sanitizarTexto(resumo.gitBranch, 48) : '-',
        syncRegras: versaoRegras,
        conversationId: convId,
        swarmId: null,
        resumo: resumo.atividadeAtual,
        atividadeAtual: resumo.atividadeAtual,
        tituloConversa: nome,
        fonteEstadoVivo: 'transcript',
        ultimaAtividade: resumo.ultimaDataIso,
        ...(resumo.tokens ? { tokens: resumo.tokens } : {}),
        ...(resumo.ultimosPassos.length > 0 ? { ultimosPassos: resumo.ultimosPassos } : {}),
        ...(subs.length > 0 ? { subagentes: subs } : {}),
      });
    }

    sessoesPorProjeto.set(slugProj, nos);
  }

  const swarms = descobrirSwarmsClaude(
    claudeDir,
    caminhosPorSlug,
    slugPorSessionId,
    nodeIdPorSessionId,
  );

  for (const sw of swarms) {
    if (!sw.projetoSlug || !sw.timeIdVinculado) continue;
    const nos = sessoesPorProjeto.get(sw.projetoSlug);
    const no = nos?.find(n => n.id === sw.timeIdVinculado);
    if (no) {
      no.swarmId = sw.id;
    }
  }

  return { sessoesPorProjeto, subagentesPorSessao, swarms };
}
