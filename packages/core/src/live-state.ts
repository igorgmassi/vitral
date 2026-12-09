import { closeSync, existsSync, fstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { sanitizarTexto } from './store.js';
import type { ConsumoTokensNo, NivelEsforco, PassoConversaRecente } from './types.js';

export interface DetalhesConversaViva {
  runState: 'RUNNING' | 'IDLE' | 'INDISPONIVEL' | 'N/D';
  updateTime?: string;
  title?: string;
}

export interface TelemetriaTranscript {
  modelo?: string;
  ultimaAtividade?: string;
  atividadeAtual?: string;
  ativoRecentemente: boolean;
  tokens?: ConsumoTokensNo;
  ultimosPassos?: PassoConversaRecente[];
}

interface RawToolCall {
  name?: string;
  arguments?: Record<string, unknown>;
}

interface RawTranscriptEntry {
  type?: string;
  created_at?: string;
  model?: string;
  focus?: string;
  content?: string;
  tool_calls?: RawToolCall[];
  input_tokens?: number;
  output_tokens?: number;
  cache_read_tokens?: number;
}

const REGEX_ID = /^[0-9a-f-]{8,}$/i;
const MAX_BYTES_CAUDA = 32_768;
const MAX_BYTES_COMPLETO_TOKENS = 12 * 1024 * 1024;
const MAX_BYTES_CAUDA_TOKENS = 4 * 1024 * 1024;

const cacheTranscript = new Map<string, { mtimeMs: number; size: number; dataDia: string; valor: TelemetriaTranscript }>();

export async function consultarDetalhesConversaViva(conversationId: string): Promise<DetalhesConversaViva> {
  if (!conversationId) return { runState: 'N/D' };
  const endereco = process.env.ANTIGRAVITY_LS_ADDRESS?.trim();
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN?.trim();
  if (!endereco || !csrf) return { runState: 'N/D' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const resp = await fetch(`http://${endereco}/product.v1.ConversationService/GetConversation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': csrf,
      },
      body: JSON.stringify({ conversationId }),
      signal: controller.signal,
    });
    if (!resp.ok) return { runState: 'INDISPONIVEL' };
    const data = (await resp.json()) as {
      state?: { runState?: string; updateTime?: string };
      annotations?: { title?: string };
    };
    const bruto = data.state?.runState ?? '';
    const normalizado = bruto.replace('RUN_STATE_', '');
    const runState: DetalhesConversaViva['runState'] =
      normalizado === 'RUNNING' ? 'RUNNING' : normalizado === 'IDLE' ? 'IDLE' : 'N/D';
    return {
      runState,
      ...(data.state?.updateTime ? { updateTime: data.state.updateTime } : {}),
      ...(data.annotations?.title ? { title: sanitizarTexto(data.annotations.title, 120) } : {}),
    };
  } catch {
    return { runState: 'INDISPONIVEL' };
  } finally {
    clearTimeout(timer);
  }
}

export async function consultarEstadoVivoConversa(conversationId: string): Promise<string> {
  const det = await consultarDetalhesConversaViva(conversationId);
  return det.runState === 'N/D' ? 'n/d' : det.runState === 'INDISPONIVEL' ? 'indisponivel' : det.runState;
}

export function formatarNomeModeloCurto(modeloBruto: string): string {
  const limpo = modeloBruto.trim();
  if (!limpo) return '';
  if (limpo.length <= 24 && !limpo.includes('-')) return limpo;

  const lower = limpo
    .toLowerCase()
    .replace(/^gemini-4-/, '')
    .replace(/-tiered\b/, '');

  const capitalizarToken = (tk: string) => {
    if (tk === 'xhigh') return 'XHigh';
    if (tk === 'high') return 'High';
    if (tk === 'medium') return 'Medium';
    if (tk === 'low') return 'Low';
    if (tk === 'flash') return 'Flash';
    if (tk === 'lite') return 'Lite';
    if (tk === 'pro') return 'Pro';
    return tk.charAt(0).toUpperCase() + tk.slice(1);
  };

  const partes = lower.split(/[-_]+/).filter(Boolean);
  if (partes.length === 0) return limpo;
  return partes.map(capitalizarToken).join(' ');
}

export function extrairFamiliaEsforco(modelo: string): {
  familia: string;
  esforco: NivelEsforco | null;
  curto: string;
  slug: string;
} {
  const bruto = String(modelo ?? '').trim();
  if (!bruto || bruto === '-' || bruto === 'inherit') {
    return { familia: '', esforco: null, curto: bruto, slug: bruto };
  }
  const tokens = bruto
    .toLowerCase()
    .replace(/^gemini-4-/, '')
    .replace(/-tiered\b/, '')
    .split(/[\s\-_]+/)
    .filter(Boolean);

  let esforco: NivelEsforco | null = null;
  const semEsforco: string[] = [];
  for (const tk of tokens) {
    if (tk === 'low' || tk === 'medium' || tk === 'high' || tk === 'xhigh') {
      esforco = tk;
    } else {
      semEsforco.push(tk);
    }
  }

  const familia = semEsforco.map(t => t.charAt(0).toUpperCase() + t.slice(1)).join(' ');
  const esforcoLabel =
    esforco === 'xhigh' ? 'XHigh' : esforco ? esforco.charAt(0).toUpperCase() + esforco.slice(1) : '';
  const curto = [familia, esforcoLabel].filter(Boolean).join(' ') || formatarNomeModeloCurto(bruto);
  const slugBase = semEsforco.join('-');
  const slug =
    slugBase === 'hydrogen' || slugBase === 'carbon' || slugBase === 'neon'
      ? `gemini-4-${slugBase}${esforco ? `-${esforco}` : ''}`
      : bruto.toLowerCase();

  return { familia, esforco, curto, slug };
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

function limparLinhaConteudo(raw: string): string {
  for (const linhaBruta of raw.split(/\r?\n/)) {
    const semMd = linhaBruta
      .replace(/^#+\s*/, '')
      .replace(/^[-*>]\s*/, '')
      .replace(/[*`]+/g, '')
      .trim();
    if (semMd.length >= 6) {
      return sanitizarTexto(semMd, 180);
    }
  }
  return '';
}

function extrairFocoToolCalls(toolCalls: RawToolCall[]): string {
  for (const tc of toolCalls) {
    const args = tc.arguments ?? {};
    if (tc.name === 'update_focus' && typeof args.focus === 'string' && args.focus.trim()) {
      return sanitizarTexto(args.focus, 180);
    }
  }
  for (const tc of toolCalls) {
    const args = tc.arguments ?? {};
    if (tc.name === 'run_command' && typeof args.toolSummary === 'string' && args.toolSummary.trim()) {
      return sanitizarTexto(args.toolSummary, 180);
    }
  }
  const primeira = toolCalls[0]?.name;
  if (primeira) {
    return sanitizarTexto(`Executando ${primeira}...`, 180);
  }
  return '';
}

function formatarDataLocalIso(d: Date): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function lerTelemetriaTranscriptConversa(
  conversationId: string,
  brainDirs?: string[],
): TelemetriaTranscript | null {
  const cid = conversationId.trim();
  if (!REGEX_ID.test(cid)) return null;

  const raizes = brainDirs && brainDirs.length > 0 ? brainDirs : descobrirPastasBrain();
  let caminhoLog = '';
  for (const raiz of raizes) {
    const cand = join(raiz, cid, '.system_generated', 'logs', 'transcript.jsonl');
    if (existsSync(cand)) {
      caminhoLog = cand;
      break;
    }
  }
  if (!caminhoLog) return null;

  let fd: number | undefined;
  try {
    fd = openSync(caminhoLog, 'r');
    const st = fstatSync(fd);
    const hojeLocal = formatarDataLocalIso(new Date());
    const cached = cacheTranscript.get(caminhoLog);
    if (
      cached &&
      cached.mtimeMs === st.mtimeMs &&
      cached.size === st.size &&
      cached.dataDia === hojeLocal
    ) {
      const ativoAgora = cached.valor.ativoRecentemente && Date.now() - st.mtimeMs < 12_000;
      return { ...cached.valor, ativoRecentemente: ativoAgora };
    }

    const tamanho = st.size;
    if (tamanho <= 0) return null;

    const maxBytesLeitura =
      tamanho <= MAX_BYTES_COMPLETO_TOKENS ? tamanho : MAX_BYTES_CAUDA_TOKENS;
    const inicioTokens = Math.max(0, tamanho - maxBytesLeitura);
    const lenTokens = tamanho - inicioTokens;
    const bufTokens = Buffer.allocUnsafe(lenTokens);
    const lidosTokens = readSync(fd, bufTokens, 0, lenTokens, inicioTokens);
    let textoCompleto = bufTokens.subarray(0, lidosTokens).toString('utf8');
    if (inicioTokens > 0) {
      const idx = textoCompleto.indexOf('\n');
      textoCompleto = idx >= 0 ? textoCompleto.slice(idx + 1) : '';
    }

    let entradaTotal = 0;
    let saidaTotal = 0;
    let cacheLeituraTotal = 0;
    let turnosTotal = 0;
    let entradaHoje = 0;
    let saidaHoje = 0;
    let cacheLeituraHoje = 0;
    let turnosHoje = 0;

    for (const linhaBruta of textoCompleto.split(/\r?\n/)) {
      if (!linhaBruta.includes('PLANNER_RESPONSE') || !linhaBruta.includes('input_tokens')) continue;
      try {
        const reg = JSON.parse(linhaBruta) as RawTranscriptEntry;
        if (reg.type !== 'PLANNER_RESPONSE') continue;
        const inp = typeof reg.input_tokens === 'number' ? reg.input_tokens : 0;
        const out = typeof reg.output_tokens === 'number' ? reg.output_tokens : 0;
        const cac = typeof reg.cache_read_tokens === 'number' ? reg.cache_read_tokens : 0;
        if (inp === 0 && out === 0 && cac === 0) continue;

        entradaTotal += inp;
        saidaTotal += out;
        cacheLeituraTotal += cac;
        turnosTotal += 1;

        if (typeof reg.created_at === 'string' && reg.created_at) {
          const dt = new Date(reg.created_at);
          if (!Number.isNaN(dt.getTime()) && formatarDataLocalIso(dt) === hojeLocal) {
            entradaHoje += inp;
            saidaHoje += out;
            cacheLeituraHoje += cac;
            turnosHoje += 1;
          }
        }
      } catch {
      }
    }

    const baseCache = entradaTotal + cacheLeituraTotal;
    const taxaCachePct = baseCache > 0 ? Math.round((cacheLeituraTotal / baseCache) * 100) : 0;

    const textoCauda =
      textoCompleto.length > MAX_BYTES_CAUDA ? textoCompleto.slice(-MAX_BYTES_CAUDA) : textoCompleto;
    const linhas = textoCauda.split(/\r?\n/);
    let modelo: string | undefined;
    let ultimaData: string | undefined;
    let atividadeAtual: string | undefined;
    let ultimoPlannerTinhaToolSemContent = false;
    let viuUltimoPlanner = false;
    const ultimosPassos: PassoConversaRecente[] = [];

    for (let i = linhas.length - 1; i >= 0; i -= 1) {
      const linha = linhas[i].trim();
      if (!linha) continue;
      let reg: RawTranscriptEntry;
      try {
        reg = JSON.parse(linha) as RawTranscriptEntry;
      } catch {
        continue;
      }

      if (reg.type !== 'PLANNER_RESPONSE') continue;

      if (!viuUltimoPlanner) {
        viuUltimoPlanner = true;
        const temTools = Array.isArray(reg.tool_calls) && reg.tool_calls.length > 0;
        const temConteudo = Boolean(reg.content?.trim());
        ultimoPlannerTinhaToolSemContent = temTools && !temConteudo;
      }

      if (!modelo && typeof reg.model === 'string' && reg.model.trim()) {
        modelo = formatarNomeModeloCurto(reg.model);
      }
      if (!ultimaData && typeof reg.created_at === 'string' && reg.created_at.trim()) {
        ultimaData = reg.created_at.trim();
      }

      let tipoPasso: PassoConversaRecente['tipo'] | null = null;
      let textoPasso = '';
      if (typeof reg.focus === 'string' && reg.focus.trim()) {
        tipoPasso = 'foco';
        textoPasso = sanitizarTexto(reg.focus, 160);
      } else if (Array.isArray(reg.tool_calls) && reg.tool_calls.length > 0) {
        const temUpdateFocus = reg.tool_calls.some(
          tc => tc.name === 'update_focus' && typeof tc.arguments?.focus === 'string' && tc.arguments.focus.trim(),
        );
        tipoPasso = temUpdateFocus ? 'foco' : 'ferramenta';
        textoPasso = sanitizarTexto(extrairFocoToolCalls(reg.tool_calls), 160);
      } else if (typeof reg.content === 'string' && reg.content.trim()) {
        tipoPasso = 'resposta';
        textoPasso = sanitizarTexto(limparLinhaConteudo(reg.content), 160);
      }

      if (!atividadeAtual && textoPasso) {
        atividadeAtual = textoPasso;
      }

      if (ultimosPassos.length < 6 && tipoPasso && textoPasso) {
        const inp = typeof reg.input_tokens === 'number' ? reg.input_tokens : 0;
        const out = typeof reg.output_tokens === 'number' ? reg.output_tokens : 0;
        const somaTk = inp + out;
        ultimosPassos.push({
          hora: typeof reg.created_at === 'string' ? reg.created_at : st.mtime.toISOString(),
          tipo: tipoPasso,
          texto: textoPasso,
          ...(somaTk > 0 ? { tokens: somaTk } : {}),
        });
      }

      if (modelo && ultimaData && atividadeAtual && ultimosPassos.length >= 6) break;
    }

    const mtimeIso = st.mtime.toISOString();
    const ultimaAtividade =
      ultimaData && ultimaData.localeCompare(mtimeIso) > 0 ? ultimaData : mtimeIso;
    const valor: TelemetriaTranscript = {
      ...(modelo ? { modelo } : {}),
      ultimaAtividade,
      ...(atividadeAtual ? { atividadeAtual } : {}),
      ativoRecentemente: ultimoPlannerTinhaToolSemContent && Date.now() - st.mtimeMs < 12_000,
      ...(ultimosPassos.length > 0 ? { ultimosPassos } : {}),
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
    };
    cacheTranscript.set(caminhoLog, { mtimeMs: st.mtimeMs, size: st.size, dataDia: hojeLocal, valor });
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
