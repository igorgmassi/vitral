import { existsSync, readdirSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { lerConfiguracaoGlobal, lerIndiceProjetos } from './attach.js';
import { registrarEventoReplaySilencioso } from './memoria-db.js';
import { sincronizarObsidianSilencioso } from './obsidian-sync.js';
import { obterCaminhosProjeto } from './paths.js';
import {
  agoraIso,
  anexarLinha,
  garantirPasta,
  gravarJson,
  gravarTexto,
  horaCurta,
  lerJson,
  lerTexto,
  proximoIdSequencial,
  sanitizarTexto,
} from './store.js';
import type {
  Aprovacao,
  Complexidade,
  DiagnosticoWatchdog,
  EntradaChangelog,
  EntradaIndiceProjeto,
  EstadoOrdem,
  EstadoProjetoCompleto,
  EventoTimeline,
  EvidenciaItem,
  FavoritoProjeto,
  IndiceAprovacoes,
  IndiceOrdens,
  MensagemMural,
  MetricasFluxo,
  NoEquipe,
  Ordem,
  PreferenciasOperador,
  ProjetoManifesto,
  RegistroTimes,
  StatusAprovacao,
  TipoAprovacao,
  TipoMensagemMural,
} from './types.js';

const ORDENS_ATIVAS: Set<EstadoOrdem> = new Set([
  'despachada',
  'aceita',
  'em_andamento',
  'em_revisao',
  'bloqueada',
]);

const EXTENSOES_EVIDENCIA = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);

function lerChangelogMarkdown(conteudo: string): EntradaChangelog[] {
  const entradas: EntradaChangelog[] = [];
  const blocos = conteudo.split(/\n## /).slice(1);
  for (const bloco of blocos) {
    const linhas = bloco.split('\n');
    const cab = linhas[0] ?? '';
    const matchCab = /^(v\d+)\s+—\s+([^\s]+)\s+\(Autor:\s+([^)]+)\)/.exec(cab.trim());
    const linhaResumo = linhas.find(l => l.startsWith('- **Resumo:**'));
    if (matchCab) {
      entradas.push({
        versao: matchCab[1],
        data: matchCab[2],
        autor: matchCab[3],
        resumo: linhaResumo ? linhaResumo.replace('- **Resumo:**', '').trim() : '',
      });
    }
  }
  return entradas.reverse();
}

function lerMensagensMural(mensagensDir: string): MensagemMural[] {
  if (!existsSync(mensagensDir)) return [];
  const arquivos = readdirSync(mensagensDir)
    .filter(n => n.startsWith('MSG-') && n.endsWith('.md'))
    .sort()
    .reverse();

  const lista: MensagemMural[] = [];
  for (const arq of arquivos) {
    const texto = lerTexto(join(mensagensDir, arq), '');
    const cab = /^#\s+(MSG-\d+)\s+—\s+(.+)$/m.exec(texto);
    const de = /^-\s+\*\*De:\*\*\s+(.+)$/m.exec(texto)?.[1]?.trim() ?? 'sistema';
    const para = /^-\s+\*\*Para:\*\*\s+(.+)$/m.exec(texto)?.[1]?.trim() ?? 'todos';
    const tipo = (/^-\s+\*\*Tipo:\*\*\s+(.+)$/m.exec(texto)?.[1]?.trim() ?? 'COORDENACAO') as TipoMensagemMural;
    const data = /^-\s+\*\*Data:\*\*\s+(.+)$/m.exec(texto)?.[1]?.trim() ?? '';
    const partes = texto.split(/\n\n/);
    const corpo = partes.slice(2).join('\n\n').trim();
    lista.push({
      id: cab?.[1] ?? arq.replace('.md', ''),
      hora: horaCurta(data),
      criadaEm: data,
      de,
      para,
      tipo,
      assunto: cab?.[2]?.trim() ?? arq,
      corpo,
      arquivo: `mensagens/${arq}`,
    });
  }
  return lista;
}

function normalizarStatusOrdem(valor: unknown): EstadoOrdem {
  const s = String(valor ?? '').trim().toLowerCase();
  if (
    s === 'rascunho' ||
    s === 'despachada' ||
    s === 'aceita' ||
    s === 'em_andamento' ||
    s === 'em_revisao' ||
    s === 'bloqueada' ||
    s === 'concluida' ||
    s === 'cancelada'
  ) {
    return s;
  }
  if (s === 'em desenvolvimento' || s === 'em andamento') return 'em_andamento';
  if (s === 'em revisão' || s === 'revisao') return 'em_revisao';
  if (s === 'concluída' || s === 'entregue') return 'concluida';
  return 'em_andamento';
}

function inferirEtapaPorStatus(status: EstadoOrdem): number {
  if (status === 'rascunho' || status === 'despachada') return 1;
  if (status === 'aceita') return 2;
  if (status === 'em_andamento' || status === 'bloqueada') return 3;
  if (status === 'em_revisao') return 4;
  return 5;
}

function normalizarEstadoNo(status: unknown): NoEquipe['estado'] {
  const s = String(status ?? '').trim().toLowerCase();
  if (s === 'running' || s === 'ocupado' || s === 'trabalhando' || s === 'em_execucao') return 'RUNNING';
  if (s === 'blocked' || s === 'bloqueado') return 'BLOCKED';
  if (s === 'offline' || s === 'inativo' || s === 'arquivado') return 'OFFLINE';
  return 'IDLE';
}

function ehNoTemporarioRegistro(raw: {
  id?: unknown;
  tipo?: unknown;
  temporario?: unknown;
  prefixoWorktree?: unknown;
}): boolean {
  if (raw.temporario === true || String(raw.tipo ?? '').trim().toLowerCase() === 'temporario') {
    return true;
  }
  const idLower = String(raw.id ?? '').trim().toLowerCase();
  const prefLower = String(raw.prefixoWorktree ?? '').trim().toLowerCase();
  return idLower.startsWith('temp-') || idLower.startsWith('tmp-') || prefLower.startsWith('tmp-');
}

function normalizarRegistroTimes(raw: unknown): RegistroTimes {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const verRegras = String(obj.ultimaVersaoRegras ?? 'v1');
  if (Array.isArray(obj.nos)) {
    const nosNormalizados = (obj.nos as NoEquipe[]).map(no => {
      if (!ehNoTemporarioRegistro(no)) return no;
      return {
        ...no,
        tipo: 'temporario' as const,
        temporario: true,
        origemDescoberta: no.origemDescoberta ?? ('registro' as const),
      };
    });
    return {
      versaoProtocolo: String(obj.versaoProtocolo ?? '2.0'),
      ultimaVersaoRegras: verRegras,
      nos: nosNormalizados,
    };
  }

  const nos: NoEquipe[] = [];
  const agora = agoraIso();
  if (obj.orquestrador && typeof obj.orquestrador === 'object') {
    const orq = obj.orquestrador as Record<string, unknown>;
    nos.push({
      id: String(orq.id ?? 'orquestrador'),
      tipo: 'orquestrador',
      nome: sanitizarTexto(String(orq.nome ?? 'Orquestrador'), 80),
      papel: 'Coordenação estratégica e arbitragem',
      prefixoWorktree: 'sem-worktree',
      estado: normalizarEstadoNo(orq.status ?? 'IDLE'),
      modelo: String(orq.modelo ?? '-'),
      complexidade: 'alta',
      ordemAtual: null,
      faseAtual: sanitizarTexto(String(orq.focoAtual ?? 'coordenação'), 80),
      worktree: '-',
      syncRegras: String(orq.ultimaSincronizacaoRegras ?? verRegras),
      conversationId: String(orq.conversationId ?? ''),
      swarmId: null,
      resumo: sanitizarTexto(String(orq.focoAtual ?? ''), 240),
      ultimaAtividade: String(orq.ultimaAtividade ?? agora),
    });
  }

  const times = Array.isArray(obj.times) ? obj.times : [];
  for (const item of times) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, unknown>;
    const prefixo = String(t.prefixoWorktree ?? 'sem-worktree');
    const ehTemp = ehNoTemporarioRegistro(t);
    const tipoNo: NoEquipe['tipo'] = ehTemp ? 'temporario' : prefixo === 'sem-worktree' ? 'nucleo' : 'time';
    const comp = String(t.complexidade ?? 'media');
    const complexidade: Complexidade = comp === 'baixa' || comp === 'alta' ? comp : 'media';
    nos.push({
      id: String(t.id ?? t.nome ?? 'no'),
      tipo: tipoNo,
      nome: sanitizarTexto(String(t.nome ?? t.id ?? 'Nó'), 80),
      papel: sanitizarTexto(
        String(
          t.especialidade ??
            t.papel ??
            (ehTemp ? 'Sessão temporária' : tipoNo === 'nucleo' ? 'Núcleo de apoio' : 'Entrega paralela'),
        ),
        160,
      ),
      prefixoWorktree: prefixo,
      estado: normalizarEstadoNo(t.status ?? t.estado),
      modelo: String(t.modelo ?? '-'),
      complexidade,
      ordemAtual: t.ordemAtual ? String(t.ordemAtual) : null,
      faseAtual: sanitizarTexto(String(t.faseAtual ?? t.status ?? 'ocioso'), 80),
      worktree: String(t.worktree ?? '-'),
      syncRegras: String(t.ultimaSincronizacaoRegras ?? t.syncRegras ?? verRegras),
      conversationId: String(t.conversationId ?? ''),
      swarmId: t.swarmId ? String(t.swarmId) : null,
      resumo: sanitizarTexto(String(t.focoAtual ?? t.resumo ?? ''), 240),
      ultimaAtividade: String(t.ultimaAtividade ?? agora),
      ...(ehTemp ? { temporario: true, origemDescoberta: 'registro' as const } : {}),
    });
  }

  return {
    versaoProtocolo: String(obj.versaoProtocolo ?? '2.0'),
    ultimaVersaoRegras: verRegras,
    nos,
  };
}

function normalizarIndiceOrdens(raw: unknown): IndiceOrdens {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const listaRaw = Array.isArray(obj.ordens) ? obj.ordens : [];
  const agora = agoraIso();
  const ordens: Ordem[] = [];

  for (const item of listaRaw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const status = normalizarStatusOrdem(o.status);
    const comp = String(o.complexidade ?? 'media');
    const complexidade: Complexidade = comp === 'baixa' || comp === 'alta' ? comp : 'media';
    const referenciaRaw = o.referenciaBoard ?? o.usAdo;
    const referenciaBoard = referenciaRaw ? sanitizarTexto(String(referenciaRaw), 60) : undefined;
    ordens.push({
      id: String(o.id ?? 'ORD-0000'),
      titulo: sanitizarTexto(String(o.titulo ?? o.id ?? 'Ordem'), 200),
      timeId: String(o.timeId ?? 'sem-time'),
      complexidade,
      repositorios: Array.isArray(o.repositorios) ? o.repositorios.map(r => String(r)) : [],
      dependencias: Array.isArray(o.dependencias) ? o.dependencias.map(d => String(d)) : [],
      branch: String(o.branch ?? '-'),
      worktree: String(o.worktree ?? '-'),
      status,
      etapa: typeof o.etapa === 'number' ? o.etapa : inferirEtapaPorStatus(status),
      testes: String(o.testes ?? '-'),
      pr: o.pr ? String(o.pr) : '-',
      colisaoCom: o.colisaoCom ? String(o.colisaoCom) : null,
      colisaoMitigada: Boolean(o.colisaoMitigada),
      notaStatus: sanitizarTexto(String(o.notaStatus ?? ''), 300),
      escopo: sanitizarTexto(String(o.escopo ?? o.notaStatus ?? ''), 600),
      arquivo: String(o.arquivo ?? ''),
      criadaEm: String(o.criadaEm ?? agora),
      atualizadaEm: String(o.atualizadaEm ?? o.criadaEm ?? agora),
      historico: Array.isArray(o.historico) ? o.historico.map(h => String(h)) : [],
      ...(referenciaBoard ? { referenciaBoard } : {}),
    });
  }

  return { ordens };
}

function coletarEvidenciasEmPasta(
  pastaAtual: string,
  pastaRaiz: string,
  profundidade: number,
  itens: EvidenciaItem[],
): void {
  if (!existsSync(pastaAtual)) return;
  const entradas = readdirSync(pastaAtual);
  for (const nome of entradas) {
    const full = join(pastaAtual, nome);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (profundidade < 1) {
        coletarEvidenciasEmPasta(full, pastaRaiz, profundidade + 1, itens);
      }
      continue;
    }
    if (!st.isFile()) continue;
    const ext = extname(nome).toLowerCase();
    if (!EXTENSOES_EVIDENCIA.has(ext)) continue;
    const relRaw = full.slice(pastaRaiz.length).replace(/^[/\\]+/, '');
    const rel = relRaw.replace(/\\/g, '/');
    const partes = rel.split('/');
    const grupo = partes.length > 1 ? partes[0] : undefined;
    itens.push({
      id: rel,
      arquivo: rel,
      titulo: nome.replace(ext, '').replace(/[-_]+/g, ' '),
      tipo: ext === '.svg' ? 'svg' : 'imagem',
      tamanhoBytes: st.size,
      atualizadaEm: st.mtime.toISOString(),
      ...(grupo ? { grupo } : {}),
    });
  }
}

function listarEvidenciasLocais(evidenciasDir: string): EvidenciaItem[] {
  if (!existsSync(evidenciasDir)) return [];
  const itens: EvidenciaItem[] = [];
  coletarEvidenciasEmPasta(evidenciasDir, evidenciasDir, 0, itens);
  itens.sort((a, b) => b.atualizadaEm.localeCompare(a.atualizadaEm) || b.arquivo.localeCompare(a.arquivo));
  return itens;
}

export function carregarManifestoProjeto(slug: string): ProjetoManifesto {
  return carregarManifesto(slug);
}

function carregarManifesto(slug: string): ProjetoManifesto {
  const indice = lerIndiceProjetos();
  const entrada = indice.projetos.find(p => p.slug === slug);
  const caminhos = obterCaminhosProjeto(slug);
  if (entrada && existsSync(entrada.caminhoManifesto)) {
    const m = lerJson<ProjetoManifesto | null>(entrada.caminhoManifesto, null);
    if (m) return m;
  }
  const fallback = lerJson<ProjetoManifesto | null>(caminhos.manifestoInterno, null);
  if (!fallback) {
    throw new Error(`Projeto não anexado ou manifesto ausente: ${slug}`);
  }
  return fallback;
}

export interface ResultadoSyncRegra {
  versao: string;
  atualizados: Array<{ id: string; nome: string; de: string; para: string }>;
  atualizadoEm: string;
}

export interface CaminhosFederacaoResolvidos {
  registroTimes: string;
  ordensIndice: string;
  ordensDir: string;
  aprovacoes: string;
  regrasChangelog: string;
  mensagensDir: string;
  muralIndice: string;
  ehExterna: boolean;
  caminhosInternos: ReturnType<typeof obterCaminhosProjeto>;
}

export function resolverBaseFederacao(slug: string): CaminhosFederacaoResolvidos {
  const caminhosInternos = obterCaminhosProjeto(slug);
  const manifesto = carregarManifesto(slug);
  const pastaFed = manifesto.fontesExternas?.pastaFederacao?.trim();
  const ehExterna = Boolean(pastaFed && existsSync(pastaFed));
  if (!ehExterna || !pastaFed) {
    return {
      registroTimes: caminhosInternos.registroTimes,
      ordensIndice: caminhosInternos.ordensIndice,
      ordensDir: caminhosInternos.ordensDir,
      aprovacoes: caminhosInternos.aprovacoes,
      regrasChangelog: caminhosInternos.regrasChangelog,
      mensagensDir: caminhosInternos.mensagensDir,
      muralIndice: caminhosInternos.muralIndice,
      ehExterna: false,
      caminhosInternos,
    };
  }
  return {
    registroTimes: join(pastaFed, 'registro-times.json'),
    ordensIndice: join(pastaFed, 'ordens', 'indice.json'),
    ordensDir: join(pastaFed, 'ordens'),
    aprovacoes: join(pastaFed, 'aprovacoes.json'),
    regrasChangelog: join(pastaFed, 'regras-changelog.md'),
    mensagensDir: join(pastaFed, 'mensagens'),
    muralIndice: join(pastaFed, 'mural-inter-times.md'),
    ehExterna: true,
    caminhosInternos,
  };
}

export function listarProjetosAnexados(): { projetoAtivo: string | null; projetos: EntradaIndiceProjeto[] } {
  const indice = lerIndiceProjetos();
  return {
    projetoAtivo: indice.projetoAtivo,
    projetos: indice.projetos,
  };
}

export interface DetalheOrdem {
  ordemId: string;
  conteudo: string;
  arquivo: string;
  evidenciasRelacionadas: EvidenciaItem[];
}

function calcularMetricasFluxo(ordens: Ordem[]): MetricasFluxo {
  const porStatus: Record<string, number> = {};
  const porComplexidade: Record<string, number> = {};
  const porTime: Record<string, number> = {};
  const mapaRepos = new Map<string, number>();

  for (const o of ordens) {
    porStatus[o.status] = (porStatus[o.status] ?? 0) + 1;
    porComplexidade[o.complexidade] = (porComplexidade[o.complexidade] ?? 0) + 1;
    porTime[o.timeId] = (porTime[o.timeId] ?? 0) + 1;
    for (const r of o.repositorios) {
      mapaRepos.set(r, (mapaRepos.get(r) ?? 0) + 1);
    }
  }

  const porRepositorio = Array.from(mapaRepos.entries())
    .map(([repositorio, total]) => ({ repositorio, total }))
    .sort((a, b) => b.total - a.total || a.repositorio.localeCompare(b.repositorio));

  return {
    totalOrdens: ordens.length,
    porStatus,
    porComplexidade,
    porTime,
    porRepositorio,
  };
}

function normalizarDataEvento(raw: string): string {
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return `${raw.trim()}T12:00:00Z`;
  return raw;
}

function montarTimelineUnificada(
  ordens: Ordem[],
  evidencias: EvidenciaItem[],
  mural: MensagemMural[],
  changelog: EntradaChangelog[],
  aprovacoes: Aprovacao[],
): EventoTimeline[] {
  const eventos: EventoTimeline[] = [];

  for (const o of ordens) {
    eventos.push({
      id: `ord-${o.id}`,
      tipo: 'ordem',
      data: normalizarDataEvento(o.atualizadaEm || o.criadaEm),
      titulo: `${o.id} [${o.status}] — ${o.titulo}`,
      detalhe: `${o.timeId} · ${o.repositorios.join(', ') || 'sem repo'}`,
      refId: o.id,
    });
  }

  for (const ev of evidencias) {
    eventos.push({
      id: `ev-${ev.id}`,
      tipo: 'evidencia',
      data: normalizarDataEvento(ev.atualizadaEm),
      titulo: `Evidência: ${ev.titulo}`,
      detalhe: ev.grupo ? `${ev.grupo} · ${ev.arquivo}` : ev.arquivo,
      refId: ev.arquivo,
    });
  }

  for (const m of mural) {
    eventos.push({
      id: `msg-${m.id}`,
      tipo: m.tipo === 'REGRA' ? 'regra' : 'mural',
      data: normalizarDataEvento(m.criadaEm),
      titulo: `${m.id} (${m.de} → ${m.para})`,
      detalhe: m.assunto,
      refId: m.id,
    });
  }

  for (const r of changelog) {
    eventos.push({
      id: `reg-${r.versao}`,
      tipo: 'regra',
      data: normalizarDataEvento(r.data),
      titulo: `Regra ${r.versao} (${r.autor})`,
      detalhe: r.resumo,
      refId: r.versao,
    });
  }

  for (const a of aprovacoes) {
    eventos.push({
      id: `apr-${a.id}`,
      tipo: 'aprovacao',
      data: normalizarDataEvento(a.resolvidaEm || a.criadaEm),
      titulo: `${a.id} [${a.status}] — ${a.titulo}`,
      detalhe: `${a.tipo} · ${a.timeId}`,
      refId: a.id,
    });
  }

  eventos.sort((a, b) => b.data.localeCompare(a.data));
  return eventos.slice(0, 30);
}

export function lerMarkdownOrdem(slug: string, ordemId: string): DetalheOrdem {
  const limpo = ordemId.trim();
  if (!limpo || limpo.includes('..') || limpo.includes('/') || limpo.includes('\\') || limpo.includes(':')) {
    throw new Error(`Identificador de ordem inválido: ${ordemId}`);
  }
  const estado = carregarEstadoProjeto(slug);
  const fed = resolverBaseFederacao(slug);
  const ordem = estado.ordens.find(o => o.id === limpo);

  const candidatos: string[] = [];
  if (ordem?.arquivo) {
    const relLimpo = ordem.arquivo.trim().replace(/^[/\\]+/, '');
    if (relLimpo && !relLimpo.includes('..') && !relLimpo.includes(':')) {
      const raizFed = resolve(fed.ordensDir, '..');
      const alvoFed = resolve(raizFed, relLimpo);
      if (alvoFed.toLowerCase().startsWith(`${raizFed.toLowerCase()}${sep}`)) {
        candidatos.push(alvoFed);
      }
      const raizInt = resolve(fed.caminhosInternos.raizEstado);
      const alvoInt = resolve(raizInt, relLimpo);
      if (alvoInt.toLowerCase().startsWith(`${raizInt.toLowerCase()}${sep}`)) {
        candidatos.push(alvoInt);
      }
    }
  }
  candidatos.push(join(fed.ordensDir, `${limpo}.md`), join(fed.caminhosInternos.ordensDir, `${limpo}.md`));

  let caminhoEncontrado = '';
  let conteudoBruto = '';
  for (const c of candidatos) {
    if (existsSync(c)) {
      caminhoEncontrado = c;
      conteudoBruto = lerTexto(c, '');
      break;
    }
  }

  const tokens = new Set<string>();
  tokens.add(limpo.toLowerCase());
  const fonteTokens = `${ordem?.referenciaBoard ?? ''} ${ordem?.titulo ?? ''}`;
  for (const m of fonteTokens.matchAll(/\d{3,}/g)) {
    tokens.add(m[0].toLowerCase());
  }

  const evidenciasRelacionadas = estado.evidencias.filter(ev => {
    const alvo = `${ev.grupo ?? ''} ${ev.arquivo}`.toLowerCase();
    for (const tk of tokens) {
      if (alvo.includes(tk)) return true;
    }
    return false;
  });

  return {
    ordemId: limpo,
    conteudo: sanitizarTexto(conteudoBruto, 64000),
    arquivo: caminhoEncontrado || `ordens/${limpo}.md`,
    evidenciasRelacionadas,
  };
}

export function lerPreferenciasProjeto(slug: string): PreferenciasOperador {
  const caminhos = obterCaminhosProjeto(slug);
  const raw = lerJson<Partial<PreferenciasOperador>>(caminhos.preferencias, {});
  return {
    favoritos: Array.isArray(raw.favoritos) ? raw.favoritos : [],
    ordensRevisadas: raw.ordensRevisadas && typeof raw.ordensRevisadas === 'object' ? raw.ordensRevisadas : {},
    ...(typeof raw.perfilEsforcoAtivo === 'string' && raw.perfilEsforcoAtivo
      ? { perfilEsforcoAtivo: raw.perfilEsforcoAtivo }
      : {}),
    ...(raw.esforcoWorkers && typeof raw.esforcoWorkers === 'object'
      ? { esforcoWorkers: raw.esforcoWorkers }
      : {}),
    ...(Array.isArray(raw.perfisCustom) ? { perfisCustom: raw.perfisCustom } : {}),
  };
}

export function alternarFavoritoProjeto(
  slug: string,
  item: Omit<FavoritoProjeto, 'criadoEm'> & { criadoEm?: string },
): PreferenciasOperador {
  const caminhos = obterCaminhosProjeto(slug);
  const prefs = lerPreferenciasProjeto(slug);
  const idx = prefs.favoritos.findIndex(f => f.id === item.id);
  if (idx >= 0) {
    prefs.favoritos.splice(idx, 1);
  } else {
    prefs.favoritos.unshift({
      id: sanitizarTexto(item.id, 180),
      tipo: item.tipo,
      titulo: sanitizarTexto(item.titulo, 160),
      ...(item.subtitulo ? { subtitulo: sanitizarTexto(item.subtitulo, 160) } : {}),
      alvo: sanitizarTexto(item.alvo, 240),
      ...(typeof item.origemIdx === 'number' ? { origemIdx: item.origemIdx } : {}),
      criadoEm: item.criadoEm || agoraIso(),
    });
  }
  gravarJson(caminhos.preferencias, prefs);
  return prefs;
}

export function alternarOrdemRevisada(
  slug: string,
  ordemId: string,
  revisada?: boolean,
): PreferenciasOperador {
  const caminhos = obterCaminhosProjeto(slug);
  const prefs = lerPreferenciasProjeto(slug);
  const idLimpo = sanitizarTexto(ordemId.trim(), 60);
  const jaExiste = Boolean(prefs.ordensRevisadas[idLimpo]);
  const marcar = revisada !== undefined ? revisada : !jaExiste;
  if (marcar) {
    prefs.ordensRevisadas[idLimpo] = agoraIso();
  } else {
    delete prefs.ordensRevisadas[idLimpo];
  }
  gravarJson(caminhos.preferencias, prefs);
  return prefs;
}

export function carregarEstadoProjeto(slug: string): EstadoProjetoCompleto {
  const manifesto = carregarManifesto(slug);
  const fed = resolverBaseFederacao(slug);
  const caminhos = fed.caminhosInternos;
  const arquivoRegistro =
    fed.ehExterna && existsSync(fed.registroTimes) ? fed.registroTimes : caminhos.registroTimes;
  const arquivoOrdens =
    fed.ehExterna && existsSync(fed.ordensIndice) ? fed.ordensIndice : caminhos.ordensIndice;
  const arquivoAprovacoes =
    fed.ehExterna && existsSync(fed.aprovacoes) ? fed.aprovacoes : caminhos.aprovacoes;
  const arquivoChangelog =
    fed.ehExterna && existsSync(fed.regrasChangelog) ? fed.regrasChangelog : caminhos.regrasChangelog;
  const dirMensagens =
    fed.ehExterna && existsSync(fed.mensagensDir) ? fed.mensagensDir : caminhos.mensagensDir;

  const registro = normalizarRegistroTimes(
    lerJson<unknown>(arquivoRegistro, {
      versaoProtocolo: '2.0',
      ultimaVersaoRegras: 'v1',
      nos: [],
    }),
  );
  const ordIdx = normalizarIndiceOrdens(lerJson<unknown>(arquivoOrdens, { ordens: [] }));
  const aprIdx = lerJson<IndiceAprovacoes>(arquivoAprovacoes, { aprovacoes: [] });
  const changelog = lerChangelogMarkdown(lerTexto(arquivoChangelog, ''));
  const mural = lerMensagensMural(dirMensagens);

  const evidenciasMapa = new Map<string, EvidenciaItem>();
  const pastaEvidExterna = manifesto.fontesExternas?.pastaEvidencias;
  if (pastaEvidExterna && existsSync(pastaEvidExterna)) {
    for (const item of listarEvidenciasLocais(pastaEvidExterna)) {
      evidenciasMapa.set(item.arquivo, item);
    }
  }
  for (const item of listarEvidenciasLocais(caminhos.evidenciasDir)) {
    if (!evidenciasMapa.has(item.arquivo)) {
      evidenciasMapa.set(item.arquivo, item);
    }
  }
  const evidencias = Array.from(evidenciasMapa.values()).sort(
    (a, b) => b.atualizadaEm.localeCompare(a.atualizadaEm) || b.arquivo.localeCompare(a.arquivo),
  );
  const cfg = lerConfiguracaoGlobal();
  const agoraMs = Date.now();
  const verAtual = registro.ultimaVersaoRegras;

  const alertas: string[] = [];
  for (const no of registro.nos) {
    if (no.estado !== 'OFFLINE' && no.syncRegras !== verAtual) {
      alertas.push(`SYNC: ${no.nome} em ${no.syncRegras} (vigente: ${verAtual})`);
    }
    if (no.estado === 'BLOCKED') {
      alertas.push(`BLOQUEIO: ${no.nome} bloqueado em ${no.ordemAtual ?? '-'}`);
    }
  }
  for (const ord of ordIdx.ordens) {
    if (!ORDENS_ATIVAS.has(ord.status)) continue;
    if (ord.colisaoCom && !ord.colisaoMitigada) {
      alertas.push(`COLISAO: ${ord.id} (${ord.timeId}) sobrepõe ${ord.colisaoCom}`);
    }
    if (ord.status === 'bloqueada') {
      alertas.push(`ORDEM_BLOQUEADA: ${ord.id} (${ord.timeId}) — ${ord.notaStatus}`);
    } else {
      const dt = Date.parse(ord.atualizadaEm);
      if (!Number.isNaN(dt)) {
        const mins = Math.floor((agoraMs - dt) / 60000);
        if (mins >= cfg.alertaSemAtualizacaoMinutos) {
          alertas.push(`SEM_ATUALIZACAO: ${ord.id} (${ord.timeId}) há ${mins} min em ${ord.status}`);
        }
      }
    }
  }
  for (const apr of aprIdx.aprovacoes) {
    if (apr.status === 'pendente') {
      alertas.push(`APR_PENDENTE: ${apr.id} [${apr.tipo}] de ${apr.timeId} — ${apr.titulo}`);
    }
  }

  const metricas = calcularMetricasFluxo(ordIdx.ordens);
  const timeline = montarTimelineUnificada(
    ordIdx.ordens,
    evidencias,
    mural,
    changelog,
    aprIdx.aprovacoes,
  );

  return {
    manifesto,
    registro,
    ordens: ordIdx.ordens,
    aprovacoes: aprIdx.aprovacoes,
    mural,
    changelog,
    evidencias,
    ambientes: [
      {
        nome: `Core (${manifesto.projeto.slug})`,
        status: 'saudavel',
        detalhe: `${manifesto.repositorios.length} repositório(s) · autonomia ${manifesto.politica.autonomia}`,
      },
      {
        nome: `Board (${manifesto.board.adaptador})`,
        status: 'saudavel',
        detalhe: manifesto.board.origem ? `Origem: ${manifesto.board.origem}` : 'Modo local configurado',
      },
    ],
    alertas,
    timeline,
    metricas,
    preferencias: lerPreferenciasProjeto(slug),
  };
}

export function registrarNo(
  slug: string,
  dados: Partial<NoEquipe> & { id: string; nome: string },
): NoEquipe {
  const caminhos = obterCaminhosProjeto(slug);
  const reg = lerJson<RegistroTimes>(caminhos.registroTimes, {
    versaoProtocolo: '2.0',
    ultimaVersaoRegras: 'v1',
    nos: [],
  });
  const ts = agoraIso();
  const idx = reg.nos.findIndex(n => n.id === dados.id);
  if (idx >= 0) {
    reg.nos[idx] = {
      ...reg.nos[idx],
      ...dados,
      ultimaAtividade: ts,
    };
  } else {
    reg.nos.push({
      id: dados.id,
      tipo: dados.tipo ?? 'time',
      nome: dados.nome,
      papel: dados.papel ?? 'Entrega paralela em worktree',
      prefixoWorktree: dados.prefixoWorktree ?? `${dados.id.slice(0, 2)}-`,
      estado: dados.estado ?? 'IDLE',
      modelo: dados.modelo ?? 'Neon Medium',
      complexidade: dados.complexidade ?? 'media',
      ordemAtual: dados.ordemAtual ?? null,
      faseAtual: dados.faseAtual ?? 'ocioso',
      worktree: dados.worktree ?? '-',
      syncRegras: dados.syncRegras ?? reg.ultimaVersaoRegras,
      conversationId: dados.conversationId ?? '',
      swarmId: dados.swarmId ?? null,
      resumo: dados.resumo ?? '',
      ultimaAtividade: ts,
    });
  }
  gravarJson(caminhos.registroTimes, reg);
  sincronizarObsidianSilencioso(slug, 'registrar-no');
  return reg.nos.find(n => n.id === dados.id)!;
}

export function calibrarModeloNo(slug: string, noId: string, modelo: string): NoEquipe {
  const fed = resolverBaseFederacao(slug);
  const raw = lerJson<Record<string, unknown>>(fed.registroTimes, {
    versaoProtocolo: '2.0',
    ultimaVersaoRegras: 'v1',
    nos: [],
  });
  const ts = agoraIso();
  const modeloLimpo = modelo.trim();

  if (Array.isArray(raw.nos)) {
    const nos = raw.nos as NoEquipe[];
    const no = nos.find(n => n.id === noId);
    if (!no) throw new Error(`Nó não encontrado: ${noId}`);
    no.modelo = modeloLimpo;
    no.ultimaAtividade = ts;
    gravarJson(fed.registroTimes, raw);
    sincronizarObsidianSilencioso(slug, 'calibrar-modelo');
    return no;
  }

  let encontrado = false;
  if (raw.orquestrador && typeof raw.orquestrador === 'object') {
    const orq = raw.orquestrador as Record<string, unknown>;
    if (String(orq.id ?? 'orquestrador') === noId) {
      orq.modelo = modeloLimpo;
      orq.atualizadoEm = ts;
      orq.ultimaAtividade = ts;
      encontrado = true;
    }
  }
  const times = Array.isArray(raw.times) ? (raw.times as Array<Record<string, unknown>>) : [];
  for (const t of times) {
    if (String(t.id ?? '') === noId) {
      t.modelo = modeloLimpo;
      t.atualizadoEm = ts;
      t.ultimaAtividade = ts;
      encontrado = true;
    }
  }
  const nucleos = Array.isArray(raw.nucleos) ? (raw.nucleos as Array<Record<string, unknown>>) : [];
  for (const n of nucleos) {
    if (String(n.id ?? '') === noId) {
      n.modelo = modeloLimpo;
      n.atualizadoEm = ts;
      n.ultimaAtividade = ts;
      encontrado = true;
    }
  }
  if (!encontrado) throw new Error(`Nó não encontrado: ${noId}`);
  gravarJson(fed.registroTimes, raw);
  const normalizado = normalizarRegistroTimes(raw).nos.find(n => n.id === noId);
  if (!normalizado) throw new Error(`Nó não encontrado após gravação: ${noId}`);
  sincronizarObsidianSilencioso(slug, 'calibrar-modelo');
  return normalizado;
}

export function calibrarEsforcoEmLote(
  slug: string,
  opcoes: {
    perfilId?: string;
    alteracoesNos: Array<{ noId: string; modelo: string }>;
    esforcoWorkers?: Record<string, string>;
    publicarNoMural?: boolean;
    perfisCustom?: PreferenciasOperador['perfisCustom'];
  },
): {
  atualizados: Array<{ id: string; nome: string; de: string; para: string }>;
  preferencias: PreferenciasOperador;
  mensagemMuralId?: string;
} {
  const fed = resolverBaseFederacao(slug);
  const caminhos = obterCaminhosProjeto(slug);
  const raw = lerJson<Record<string, unknown>>(fed.registroTimes, {
    versaoProtocolo: '2.0',
    ultimaVersaoRegras: 'v1',
    nos: [],
  });
  const ts = agoraIso();
  const atualizados: Array<{ id: string; nome: string; de: string; para: string }> = [];

  for (const item of opcoes.alteracoesNos) {
    const noId = item.noId.trim();
    const modeloNovo = sanitizarTexto(item.modelo.trim(), 60);
    if (!noId || !modeloNovo) continue;

    if (Array.isArray(raw.nos)) {
      const nos = raw.nos as NoEquipe[];
      const alvo = nos.find(n => n.id === noId);
      if (alvo) {
        const ant = alvo.modelo;
        alvo.modelo = modeloNovo;
        alvo.ultimaAtividade = ts;
        atualizados.push({ id: alvo.id, nome: alvo.nome, de: ant, para: modeloNovo });
      }
      continue;
    }

    if (raw.orquestrador && typeof raw.orquestrador === 'object') {
      const orq = raw.orquestrador as Record<string, unknown>;
      if (String(orq.id ?? 'orquestrador') === noId) {
        const ant = String(orq.modelo ?? '-');
        orq.modelo = modeloNovo;
        orq.atualizadoEm = ts;
        orq.ultimaAtividade = ts;
        atualizados.push({
          id: noId,
          nome: String(orq.nome ?? 'Orquestrador Central'),
          de: ant,
          para: modeloNovo,
        });
        continue;
      }
    }

    const times = Array.isArray(raw.times) ? (raw.times as Array<Record<string, unknown>>) : [];
    const nucleos = Array.isArray(raw.nucleos) ? (raw.nucleos as Array<Record<string, unknown>>) : [];
    for (const reg of [...times, ...nucleos]) {
      if (String(reg.id ?? '') === noId) {
        const ant = String(reg.modelo ?? '-');
        reg.modelo = modeloNovo;
        reg.atualizadoEm = ts;
        reg.ultimaAtividade = ts;
        atualizados.push({
          id: noId,
          nome: String(reg.nome ?? noId),
          de: ant,
          para: modeloNovo,
        });
      }
    }
  }

  if (atualizados.length > 0) {
    gravarJson(fed.registroTimes, raw);
  }

  const prefs = lerPreferenciasProjeto(slug);
  if (opcoes.perfilId !== undefined) {
    prefs.perfilEsforcoAtivo = opcoes.perfilId || undefined;
  }
  if (opcoes.esforcoWorkers !== undefined) {
    prefs.esforcoWorkers = opcoes.esforcoWorkers;
  }
  if (opcoes.perfisCustom !== undefined) {
    prefs.perfisCustom = opcoes.perfisCustom;
  }
  gravarJson(caminhos.preferencias, prefs);

  let mensagemMuralId: string | undefined;
  if (opcoes.publicarNoMural) {
    const partes = atualizados.map(a => `${a.nome}: ${a.para}`);
    const partesWorkers = Object.entries(opcoes.esforcoWorkers ?? {}).map(([w, m]) => `@${w}: ${m}`);
    const resumoAlvos = [...partes, ...partesWorkers].slice(0, 8).join(' | ');
    const perfilTxt = opcoes.perfilId ? `Perfil ${opcoes.perfilId}` : 'Ajuste personalizado';
    const msg = enviarMensagemMural(slug, {
      de: 'orquestrador',
      para: 'todos',
      tipo: 'COORDENACAO',
      assunto: `Esforço calibrado (${perfilTxt})${resumoAlvos ? `: ${resumoAlvos}` : ''}`,
      corpo: [
        `Calibração de esforço aplicada em ${ts}.`,
        partes.length > 0 ? `\nAgentes: ${partes.join(', ')}` : '',
        partesWorkers.length > 0 ? `\nSwarm alvo: ${partesWorkers.join(', ')}` : '',
      ].join(''),
    });
    mensagemMuralId = msg.id;
  }

  sincronizarObsidianSilencioso(slug, 'calibrar-esforco-lote');
  return { atualizados, preferencias: prefs, ...(mensagemMuralId ? { mensagemMuralId } : {}) };
}

export interface DadosDespachoOrdem {
  titulo: string;
  timeId?: string;
  complexidade?: Complexidade;
  repositorios?: string[];
  dependencias?: string[];
  escopo?: string;
  branch?: string;
  worktree?: string;
  forcar?: boolean;
}

export function despacharOrdem(slug: string, dados: DadosDespachoOrdem): Ordem {
  const caminhos = obterCaminhosProjeto(slug);
  const reg = lerJson<RegistroTimes>(caminhos.registroTimes, {
    versaoProtocolo: '2.0',
    ultimaVersaoRegras: 'v1',
    nos: [],
  });
  const ordIdx = lerJson<IndiceOrdens>(caminhos.ordensIndice, { ordens: [] });
  const timeId = dados.timeId?.trim() || 'time-a';
  const repos = (dados.repositorios ?? []).map(r => r.trim()).filter(Boolean);

  const colisoes: Array<{ ordemId: string; timeId: string; repos: string[] }> = [];
  if (repos.length > 0) {
    for (const existente of ordIdx.ordens) {
      if (!ORDENS_ATIVAS.has(existente.status) || existente.timeId === timeId) continue;
      const comuns = repos.filter(r => existente.repositorios.includes(r));
      if (comuns.length > 0) {
        colisoes.push({ ordemId: existente.id, timeId: existente.timeId, repos: comuns });
      }
    }
  }

  if (colisoes.length > 0 && !dados.forcar) {
    const det = colisoes.map(c => `${c.ordemId} (${c.timeId}): ${c.repos.join(', ')}`).join('; ');
    throw new Error(`COLISAO_REPO: repositórios em uso em ordens ativas -> ${det}`);
  }

  const oid = proximoIdSequencial('ORD', ordIdx.ordens.map(o => o.id));
  const ts = agoraIso();
  const status: EstadoOrdem = timeId === 'pendente' ? 'rascunho' : 'despachada';
  const complexidade: Complexidade = dados.complexidade ?? 'media';
  const branch = dados.branch?.trim() || `${timeId.replace(/[^a-z0-9]/g, '').slice(0, 4)}/${oid.toLowerCase()}`;
  const worktree = dados.worktree?.trim() || `../worktrees/${oid.toLowerCase()}`;
  const colisaoCom = colisoes.length > 0 ? `${colisoes[0].ordemId} (${colisoes[0].repos.join(', ')})` : null;
  const arquivoRel = `ordens/${oid}.md`;

  const ordem: Ordem = {
    id: oid,
    titulo: sanitizarTexto(dados.titulo, 180),
    timeId,
    status,
    etapa: 1,
    complexidade,
    repositorios: repos,
    dependencias: dados.dependencias ?? [],
    branch,
    worktree,
    pr: '-',
    testes: 'aguardando',
    colisaoCom,
    colisaoMitigada: false,
    notaStatus: 'Ordem despachada pelo Orquestrador',
    escopo: sanitizarTexto(dados.escopo ?? ''),
    arquivo: arquivoRel,
    criadaEm: ts,
    atualizadaEm: ts,
    historico: [`${horaCurta(ts)} — orquestrador: ${status} (${complexidade})`],
  };

  ordIdx.ordens.push(ordem);
  gravarJson(caminhos.ordensIndice, ordIdx);

  const md = [
    `# ${oid} — ${ordem.titulo}`,
    '',
    `- **Time dono:** \`${timeId}\``,
    `- **Status:** \`${status}\``,
    `- **Complexidade:** \`${complexidade}\``,
    `- **Repositórios:** ${repos.length > 0 ? repos.map(r => `\`${r}\``).join(', ') : 'n/d'}`,
    `- **Branch:** \`${branch}\``,
    `- **Criada em:** ${ts}`,
    '',
    '## Escopo',
    '',
    ordem.escopo || '_A detalhar._',
    '',
    '## Histórico',
    '',
    `- \`${ts}\` — \`orquestrador\`: \`${status}\``,
    '',
  ].join('\n');
  gravarTexto(join(caminhos.ordensDir, `${oid}.md`), md);

  const no = reg.nos.find(n => n.id === timeId);
  if (no) {
    no.ordemAtual = oid;
    no.faseAtual = status;
    no.estado = ORDENS_ATIVAS.has(status) ? 'RUNNING' : 'IDLE';
    no.worktree = worktree;
    no.complexidade = complexidade;
    no.ultimaAtividade = ts;
    gravarJson(caminhos.registroTimes, reg);
  }

  sincronizarObsidianSilencioso(slug, `despachar-ordem:${oid}`);
  registrarEventoReplaySilencioso(slug, {
    tipo: 'ordem',
    alvo: oid,
    resumo: `Ordem ${oid} despachada para ${timeId}: ${ordem.titulo}`,
    payload: { timeId, status, complexidade, repositorios: repos },
  });
  return ordem;
}

export function atualizarOrdem(
  slug: string,
  ordemId: string,
  dados: {
    status?: EstadoOrdem;
    etapa?: number;
    pr?: string;
    testes?: string;
    nota?: string;
    autor?: string;
    colisaoMitigada?: boolean;
  },
): Ordem {
  const caminhos = obterCaminhosProjeto(slug);
  const ordIdx = lerJson<IndiceOrdens>(caminhos.ordensIndice, { ordens: [] });
  const reg = lerJson<RegistroTimes>(caminhos.registroTimes, {
    versaoProtocolo: '2.0',
    ultimaVersaoRegras: 'v1',
    nos: [],
  });
  const ordem = ordIdx.ordens.find(o => o.id === ordemId);
  if (!ordem) throw new Error(`Ordem não encontrada: ${ordemId}`);

  const ts = agoraIso();
  if (dados.status) ordem.status = dados.status;
  if (typeof dados.etapa === 'number') ordem.etapa = Math.max(1, Math.min(5, dados.etapa));
  if (dados.pr !== undefined) ordem.pr = sanitizarTexto(dados.pr, 80);
  if (dados.testes !== undefined) ordem.testes = sanitizarTexto(dados.testes, 80);
  if (dados.nota !== undefined) ordem.notaStatus = sanitizarTexto(dados.nota, 240);
  if (dados.colisaoMitigada !== undefined) ordem.colisaoMitigada = dados.colisaoMitigada;
  ordem.atualizadaEm = ts;

  const autor = dados.autor?.trim() || ordem.timeId;
  const detalhe = dados.nota ? sanitizarTexto(dados.nota, 160) : `status=${ordem.status}`;
  ordem.historico.push(`${horaCurta(ts)} — ${autor}: ${detalhe}`);
  gravarJson(caminhos.ordensIndice, ordIdx);

  anexarLinha(
    join(caminhos.ordensDir, `${ordem.id}.md`),
    `- \`${ts}\` — \`${autor}\`: \`${ordem.status}\` (${detalhe})`,
  );

  const no = reg.nos.find(n => n.id === ordem.timeId);
  if (no) {
    if (ordem.status === 'concluida' || ordem.status === 'cancelada') {
      if (no.ordemAtual === ordem.id) {
        no.ordemAtual = null;
        no.faseAtual = 'ocioso';
        no.estado = 'IDLE';
      }
    } else {
      no.ordemAtual = ordem.id;
      no.faseAtual = ordem.status;
      no.estado = ordem.status === 'bloqueada' ? 'BLOCKED' : 'RUNNING';
    }
    no.ultimaAtividade = ts;
    gravarJson(caminhos.registroTimes, reg);
  }

  sincronizarObsidianSilencioso(slug, `atualizar-ordem:${ordem.id}`);
  registrarEventoReplaySilencioso(slug, {
    tipo: 'ordem',
    alvo: ordem.id,
    resumo: `${ordem.id} -> ${ordem.status} (${detalhe})`,
    payload: { status: ordem.status, etapa: ordem.etapa, pr: ordem.pr },
  });
  return ordem;
}

export function pedirAprovacao(
  slug: string,
  dados: {
    de: string;
    titulo: string;
    tipo?: TipoAprovacao;
    ordemId?: string | null;
    detalhes?: string;
    impacto?: string;
    recomendacao?: string;
  },
): Aprovacao {
  const caminhos = obterCaminhosProjeto(slug);
  const aprIdx = lerJson<IndiceAprovacoes>(caminhos.aprovacoes, { aprovacoes: [] });
  const aid = proximoIdSequencial('APR', aprIdx.aprovacoes.map(a => a.id));
  const ts = agoraIso();

  const item: Aprovacao = {
    id: aid,
    tipo: dados.tipo ?? 'OUTRO',
    timeId: dados.de.trim(),
    ordemId: dados.ordemId ?? null,
    titulo: sanitizarTexto(dados.titulo, 200),
    detalhes: sanitizarTexto(dados.detalhes ?? '', 1200),
    impacto: sanitizarTexto(dados.impacto ?? '', 300),
    recomendacao: sanitizarTexto(dados.recomendacao ?? '', 400),
    status: 'pendente',
    decisaoUsuario: '',
    criadaEm: ts,
    resolvidaEm: null,
  };

  aprIdx.aprovacoes.push(item);
  gravarJson(caminhos.aprovacoes, aprIdx);
  sincronizarObsidianSilencioso(slug, `pedir-aprovacao:${item.id}`);
  registrarEventoReplaySilencioso(slug, {
    tipo: 'aprovacao',
    alvo: item.id,
    resumo: `APR ${item.id} (${item.tipo}) de ${item.timeId}: ${item.titulo}`,
    payload: { tipo: item.tipo, timeId: item.timeId, ordemId: item.ordemId },
  });
  return item;
}

export function responderAprovacao(
  slug: string,
  aprId: string,
  decisao: Exclude<StatusAprovacao, 'pendente'>,
  nota = '',
): Aprovacao {
  const fed = resolverBaseFederacao(slug);
  const aprIdx = lerJson<IndiceAprovacoes>(fed.aprovacoes, { aprovacoes: [] });
  const alvo = aprIdx.aprovacoes.find(a => a.id === aprId);
  if (!alvo) throw new Error(`Aprovação não encontrada: ${aprId}`);

  const ts = agoraIso();
  alvo.status = decisao;
  alvo.decisaoUsuario = sanitizarTexto(nota, 400);
  alvo.resolvidaEm = ts;
  gravarJson(fed.aprovacoes, aprIdx);

  enviarMensagemMural(slug, {
    de: 'decisor',
    para: alvo.timeId,
    tipo: 'APROVACAO',
    assunto: `${alvo.id} marcada como "${decisao}"${alvo.decisaoUsuario ? `: ${alvo.decisaoUsuario}` : ''}`,
    corpo: `Decisão registrada para ${alvo.titulo}.`,
  });

  sincronizarObsidianSilencioso(slug, `responder-aprovacao:${alvo.id}`);
  registrarEventoReplaySilencioso(slug, {
    tipo: 'aprovacao',
    alvo: alvo.id,
    resumo: `APR ${alvo.id} marcada como ${decisao}`,
    payload: { decisao, timeId: alvo.timeId },
  });
  return alvo;
}

export function enviarMensagemMural(
  slug: string,
  dados: {
    de: string;
    para?: string;
    tipo?: TipoMensagemMural;
    assunto: string;
    corpo?: string;
  },
): MensagemMural {
  const fed = resolverBaseFederacao(slug);
  garantirPasta(fed.mensagensDir);
  const existentes = readdirSync(fed.mensagensDir)
    .filter(n => n.startsWith('MSG-') && n.endsWith('.md'))
    .map(n => n.replace('.md', ''));
  const mid = proximoIdSequencial('MSG', existentes);
  const ts = agoraIso();
  const para = dados.para?.trim() || 'todos';
  const tipo: TipoMensagemMural = dados.tipo ?? 'COORDENACAO';
  const assunto = sanitizarTexto(dados.assunto, 200);
  const corpo = sanitizarTexto(dados.corpo ?? '', 2000);
  const arquivoRel = `mensagens/${mid}.md`;

  const conteudo = [
    `# ${mid} — ${assunto}`,
    '',
    `- **De:** ${dados.de}`,
    `- **Para:** ${para}`,
    `- **Tipo:** ${tipo}`,
    `- **Data:** ${ts}`,
    '',
    corpo || assunto,
    '',
  ].join('\n');
  gravarTexto(join(fed.mensagensDir, `${mid}.md`), conteudo);

  if (!existsSync(fed.muralIndice)) {
    gravarTexto(
      fed.muralIndice,
      `# Mural Inter-Times\n\n| ID | Data | De | Para | Tipo | Assunto | Arquivo |\n|---|---|---|---|---|---|---|\n`,
    );
  }
  anexarLinha(
    fed.muralIndice,
    `| ${mid} | ${ts} | ${dados.de} | ${para} | ${tipo} | ${assunto} | ${arquivoRel} |`,
  );

  const msg: MensagemMural = {
    id: mid,
    hora: horaCurta(ts),
    criadaEm: ts,
    de: dados.de,
    para,
    tipo,
    assunto,
    corpo: corpo || assunto,
    arquivo: arquivoRel,
  };
  sincronizarObsidianSilencioso(slug, `mural:${mid}`);
  registrarEventoReplaySilencioso(slug, {
    tipo: 'mural',
    alvo: mid,
    resumo: `${dados.de} -> ${para}: ${assunto}`,
    payload: { tipo, de: dados.de, para },
  });
  return msg;
}

export function publicarRegra(
  slug: string,
  resumo: string,
  autor = 'orquestrador',
): { versao: string; entrada: EntradaChangelog } {
  const fed = resolverBaseFederacao(slug);
  const raw = lerJson<Record<string, unknown>>(fed.registroTimes, {
    versaoProtocolo: '2.0',
    ultimaVersaoRegras: 'v1',
    nos: [],
  });
  const verAtual = String(raw.ultimaVersaoRegras ?? 'v1');
  const match = /^v(\d+)$/.exec(verAtual);
  const proximaVersao = match ? `v${Number.parseInt(match[1], 10) + 1}` : 'v2';
  const ts = agoraIso();
  const resumoLimpo = sanitizarTexto(resumo, 400);

  raw.ultimaVersaoRegras = proximaVersao;
  if (Array.isArray(raw.nos)) {
    for (const no of raw.nos as NoEquipe[]) {
      if (no.id === autor) {
        no.syncRegras = proximaVersao;
        no.ultimaAtividade = ts;
      }
    }
  } else {
    if (raw.orquestrador && typeof raw.orquestrador === 'object') {
      const orq = raw.orquestrador as Record<string, unknown>;
      if (String(orq.id ?? 'orquestrador') === autor) {
        orq.ultimaSincronizacaoRegras = proximaVersao;
        orq.atualizadoEm = ts;
        orq.ultimaAtividade = ts;
      }
    }
    const times = Array.isArray(raw.times) ? (raw.times as Array<Record<string, unknown>>) : [];
    for (const t of times) {
      if (String(t.id ?? '') === autor) {
        t.ultimaSincronizacaoRegras = proximaVersao;
        t.atualizadoEm = ts;
        t.ultimaAtividade = ts;
      }
    }
  }
  gravarJson(fed.registroTimes, raw);

  anexarLinha(
    fed.regrasChangelog,
    `\n## ${proximaVersao} — ${ts.slice(0, 10)} (Autor: ${autor})\n- **Resumo:** ${resumoLimpo}\n`,
  );

  enviarMensagemMural(slug, {
    de: autor,
    para: 'todos',
    tipo: 'REGRA',
    assunto: `Regra ${proximaVersao} publicada: ${resumoLimpo}`,
    corpo: resumoLimpo,
  });

  sincronizarObsidianSilencioso(slug, `publicar-regra:${proximaVersao}`);
  registrarEventoReplaySilencioso(slug, {
    tipo: 'regra',
    alvo: proximaVersao,
    resumo: `Regra ${proximaVersao}: ${resumoLimpo}`,
    payload: { autor },
  });
  return {
    versao: proximaVersao,
    entrada: {
      versao: proximaVersao,
      data: ts.slice(0, 10),
      autor,
      resumo: resumoLimpo,
    },
  };
}

export function confirmarSyncRegraDetalhado(slug: string, noIdOuTodos = 'todos'): ResultadoSyncRegra {
  const fed = resolverBaseFederacao(slug);
  const raw = lerJson<Record<string, unknown>>(fed.registroTimes, {
    versaoProtocolo: '2.0',
    ultimaVersaoRegras: 'v1',
    nos: [],
  });
  const versaoVigente = String(raw.ultimaVersaoRegras ?? 'v1');
  const ts = agoraIso();
  const atualizados: Array<{ id: string; nome: string; de: string; para: string }> = [];

  if (Array.isArray(raw.nos)) {
    for (const no of raw.nos as NoEquipe[]) {
      if (noIdOuTodos === 'todos' || no.id === noIdOuTodos) {
        const anterior = no.syncRegras || '-';
        no.syncRegras = versaoVigente;
        no.ultimaAtividade = ts;
        atualizados.push({ id: no.id, nome: no.nome, de: anterior, para: versaoVigente });
      }
    }
  } else {
    if (raw.orquestrador && typeof raw.orquestrador === 'object') {
      const orq = raw.orquestrador as Record<string, unknown>;
      const idOrq = String(orq.id ?? 'orquestrador');
      if (noIdOuTodos === 'todos' || noIdOuTodos === idOrq || noIdOuTodos === 'orquestrador') {
        const anterior = String(orq.ultimaSincronizacaoRegras ?? '-');
        orq.ultimaSincronizacaoRegras = versaoVigente;
        orq.atualizadoEm = ts;
        orq.ultimaAtividade = ts;
        atualizados.push({
          id: idOrq,
          nome: String(orq.nome ?? 'Orquestrador'),
          de: anterior,
          para: versaoVigente,
        });
      }
    }
    const times = Array.isArray(raw.times) ? (raw.times as Array<Record<string, unknown>>) : [];
    for (const t of times) {
      const idTime = String(t.id ?? '');
      if (!idTime) continue;
      if (noIdOuTodos === 'todos' || idTime === noIdOuTodos) {
        const anterior = String(t.ultimaSincronizacaoRegras ?? '-');
        t.ultimaSincronizacaoRegras = versaoVigente;
        t.atualizadoEm = ts;
        t.ultimaAtividade = ts;
        atualizados.push({
          id: idTime,
          nome: String(t.nome ?? idTime),
          de: anterior,
          para: versaoVigente,
        });
      }
    }
  }

  if (atualizados.length === 0) {
    throw new Error(`Nó não encontrado para sync: ${noIdOuTodos}`);
  }
  gravarJson(fed.registroTimes, raw);
  sincronizarObsidianSilencioso(slug, `confirmar-sync:${versaoVigente}`);
  return {
    versao: versaoVigente,
    atualizados,
    atualizadoEm: ts,
  };
}

export function confirmarSyncRegra(slug: string, noIdOuTodos = 'todos'): string {
  return confirmarSyncRegraDetalhado(slug, noIdOuTodos).versao;
}

export function gerarResumoPainel(slug: string): string {
  const estado = carregarEstadoProjeto(slug);
  const ativas = estado.ordens.filter(o => ORDENS_ATIVAS.has(o.status));
  const pendentes = estado.aprovacoes.filter(a => a.status === 'pendente');
  const linhas: string[] = [
    `# Painel Vitral — ${estado.manifesto.projeto.nome} (${slug})`,
    `Regras: ${estado.registro.ultimaVersaoRegras} | Ordens ativas: ${ativas.length} | APR pendentes: ${pendentes.length}`,
    '',
    '## Equipe',
  ];
  for (const no of estado.registro.nos) {
    linhas.push(
      `- ${no.nome} (${no.id}) | estado=${no.estado} | modelo=${no.modelo} | sync=${no.syncRegras} | ordem=${no.ordemAtual ?? '-'}`,
    );
  }
  linhas.push('', '## Ordens Ativas');
  if (ativas.length === 0) {
    linhas.push('- Nenhuma ordem ativa.');
  } else {
    for (const o of ativas) {
      linhas.push(`- ${o.id} [${o.status}] time=${o.timeId} repos=${o.repositorios.join(',')} | ${o.titulo}`);
    }
  }
  linhas.push('', '## Aprovações Pendentes');
  if (pendentes.length === 0) {
    linhas.push('- Nenhuma aprovação pendente.');
  } else {
    for (const a of pendentes) {
      linhas.push(`- ${a.id} [${a.tipo}] de=${a.timeId} | ${a.titulo}`);
    }
  }
  if (estado.alertas.length > 0) {
    linhas.push('', '## Alertas');
    for (const al of estado.alertas) linhas.push(`- ${al}`);
  }
  return linhas.join('\n');
}

export function executarWatchdog(slug: string, limiteMinutos = 30): DiagnosticoWatchdog[] {
  const estado = carregarEstadoProjeto(slug);
  const agoraMs = Date.now();
  const verVigente = estado.registro.ultimaVersaoRegras;
  const diagnosticos: DiagnosticoWatchdog[] = [];
  const ordensAtivas = new Map(
    estado.ordens.filter(o => ORDENS_ATIVAS.has(o.status)).map(o => [o.id, o]),
  );

  for (const no of estado.registro.nos) {
    if (no.syncRegras !== verVigente) {
      diagnosticos.push({
        codigo: 'SYNC_ATRASADO',
        alvo: no.id,
        detalhe: `em ${no.syncRegras} (vigente ${verVigente})`,
        acaoRecomendada: `executar confirmarSyncRegra para ${no.id}`,
      });
    }
    if (no.ordemAtual && ordensAtivas.has(no.ordemAtual)) {
      const ord = ordensAtivas.get(no.ordemAtual)!;
      const refIso = ord.ultimoHeartbeat || ord.atualizadaEm || no.ultimaAtividade;
      const refMs = Date.parse(refIso);
      const mins = Number.isNaN(refMs) ? 0 : Math.max(0, Math.floor((agoraMs - refMs) / 60000));
      if (no.estado === 'OFFLINE') {
        diagnosticos.push({
          codigo: 'RENOVAR_SESSAO',
          alvo: no.id,
          detalhe: `ordem ${ord.id} ativa, sessao offline`,
          acaoRecomendada: 'renovar sessao do executor preservando contexto',
        });
      } else if (mins >= limiteMinutos || no.estado === 'IDLE') {
        diagnosticos.push({
          codigo: 'NUDGE_RECOMENDADO',
          alvo: no.id,
          detalhe: `ordem ${ord.id} sem heartbeat ha ${mins} min (estado=${no.estado})`,
          acaoRecomendada: 'verificar progresso do time e solicitar status',
        });
      }
    }
  }

  for (const apr of estado.aprovacoes) {
    if (apr.status === 'pendente') {
      diagnosticos.push({
        codigo: 'APROVACAO_PENDENTE',
        alvo: apr.id,
        detalhe: `[${apr.tipo}] ${apr.timeId} — ${apr.titulo}`,
        acaoRecomendada: `decidir ${apr.id} (aprovada/rejeitada/ajustar)`,
      });
    }
  }

  return diagnosticos;
}

export function calcularTelemetriaOrdens(slug: string): {
  totalOrdens: number;
  concluidas: number;
  ativas: number;
  duracaoMediaMinutos: number | null;
  rodadasMediaReview: number | null;
  arquivosAlteradosTotal: number;
  testesPassaramTotal: number;
  porTime: Record<string, { total: number; concluidas: number }>;
} {
  const estado = carregarEstadoProjeto(slug);
  const concluidas = estado.ordens.filter(o => o.status === 'concluida');
  const ativas = estado.ordens.filter(o => ORDENS_ATIVAS.has(o.status));
  const duracoes: number[] = [];
  for (const o of concluidas) {
    if (typeof o.metricas?.duracaoMinutos === 'number') {
      duracoes.push(o.metricas.duracaoMinutos);
    } else {
      const t1 = Date.parse(o.criadaEm);
      const t2 = Date.parse(o.atualizadaEm);
      if (!Number.isNaN(t1) && !Number.isNaN(t2) && t2 >= t1) {
        duracoes.push(Number(((t2 - t1) / 60000).toFixed(2)));
      }
    }
  }
  const rodadas = estado.ordens
    .map(o => o.metricas?.rodadasReview)
    .filter((v): v is number => typeof v === 'number');
  const arquivosAlteradosTotal = estado.ordens.reduce(
    (acc, o) => acc + (o.metricas?.arquivosAlterados ?? 0),
    0,
  );
  const testesPassaramTotal = estado.ordens.reduce(
    (acc, o) => acc + (o.metricas?.testesPassaram ?? 0),
    0,
  );
  const porTime: Record<string, { total: number; concluidas: number }> = {};
  for (const o of estado.ordens) {
    porTime[o.timeId] ??= { total: 0, concluidas: 0 };
    porTime[o.timeId].total += 1;
    if (o.status === 'concluida') porTime[o.timeId].concluidas += 1;
  }
  return {
    totalOrdens: estado.ordens.length,
    concluidas: concluidas.length,
    ativas: ativas.length,
    duracaoMediaMinutos:
      duracoes.length > 0
        ? Number((duracoes.reduce((a, b) => a + b, 0) / duracoes.length).toFixed(2))
        : null,
    rodadasMediaReview:
      rodadas.length > 0
        ? Number((rodadas.reduce((a, b) => a + b, 0) / rodadas.length).toFixed(2))
        : null,
    arquivosAlteradosTotal,
    testesPassaramTotal,
    porTime,
  };
}

export interface EntregaPropagacaoCore {
  slug: string;
  mensagemId: string;
  versaoRegra?: string;
}

export interface ResultadoPropagacaoCore {
  propagacaoId: string;
  projetoCore: string;
  totalDestinos: number;
  publicarRegra: boolean;
  entregas: EntregaPropagacaoCore[];
  auditoriaCoreId: string;
}

export interface RegistroPropagacaoCore {
  id: string;
  criadaEm: string;
  projetoCore: string;
  tipo: TipoMensagemMural;
  publicarRegra: boolean;
  assunto: string;
  entregas: EntregaPropagacaoCore[];
  auditoriaCoreId: string;
}

interface IndicePropagacoesCore {
  propagacoes: RegistroPropagacaoCore[];
}

export function listarPropagacoesCore(projetoCoreSlug: string): RegistroPropagacaoCore[] {
  const caminhos = obterCaminhosProjeto(projetoCoreSlug.trim());
  const arquivo = join(caminhos.raizEstado, 'propagacoes-core.json');
  const dados = lerJson<IndicePropagacoesCore>(arquivo, { propagacoes: [] });
  return Array.isArray(dados.propagacoes) ? dados.propagacoes : [];
}

export function propagarDoCoreParaProjetos(
  projetoCoreSlug: string,
  opcoes: {
    destinos?: string[];
    assunto: string;
    corpo?: string;
    tipo?: TipoMensagemMural;
    publicarRegra?: boolean;
  },
): ResultadoPropagacaoCore {
  const coreSlug = projetoCoreSlug.trim();
  const estadoCore = carregarEstadoProjeto(coreSlug);
  if (!estadoCore.manifesto.projeto.ehCore) {
    throw new Error(
      'ERRO_ISOLAMENTO_PROJETOS: apenas o projeto Core pode propagar regras ou diretrizes para projetos satélites.',
    );
  }

  const assunto = sanitizarTexto(opcoes.assunto, 200);
  if (!assunto.trim()) {
    throw new Error('Informe o assunto da diretriz ou regra a propagar.');
  }
  const corpo = sanitizarTexto(opcoes.corpo ?? '', 2000);
  const desejaRegra = Boolean(opcoes.publicarRegra);
  const tipoMensagem: TipoMensagemMural = desejaRegra ? 'REGRA' : (opcoes.tipo ?? 'COORDENACAO');

  const indice = lerIndiceProjetos();
  const satelitesPermitidos = indice.projetos
    .filter(p => p.slug !== coreSlug && !p.ehCore)
    .map(p => p.slug);
  const permitidosSet = new Set(satelitesPermitidos);

  const alvos =
    opcoes.destinos && opcoes.destinos.length > 0
      ? Array.from(new Set(opcoes.destinos.map(d => d.trim()).filter(d => permitidosSet.has(d))))
      : satelitesPermitidos;

  if (alvos.length === 0) {
    throw new Error('Nenhum projeto satélite selecionado para propagação.');
  }

  const entregas: EntregaPropagacaoCore[] = [];
  for (const destSlug of alvos) {
    let versaoRegra: string | undefined;
    if (desejaRegra) {
      const pub = publicarRegra(destSlug, assunto, `core:${coreSlug}`);
      versaoRegra = pub.versao;
    }
    const msg = enviarMensagemMural(destSlug, {
      de: `core:${coreSlug}`,
      para: 'orquestrador',
      tipo: tipoMensagem,
      assunto,
      ...(corpo ? { corpo } : {}),
    });
    entregas.push({
      slug: destSlug,
      mensagemId: msg.id,
      ...(versaoRegra ? { versaoRegra } : {}),
    });
  }

  const auditMsg = enviarMensagemMural(coreSlug, {
    de: 'orquestrador',
    para: 'satelites',
    tipo: tipoMensagem,
    assunto: `[Core -> ${entregas.length} projeto(s)] ${assunto}`,
    corpo: corpo || assunto,
  });

  const caminhosCore = obterCaminhosProjeto(coreSlug);
  garantirPasta(caminhosCore.raizEstado);
  const arquivoProp = join(caminhosCore.raizEstado, 'propagacoes-core.json');
  const historico = lerJson<IndicePropagacoesCore>(arquivoProp, { propagacoes: [] });
  const listaAtual = Array.isArray(historico.propagacoes) ? historico.propagacoes : [];
  const propId = proximoIdSequencial(
    'PROP',
    listaAtual.map(p => p.id),
  );
  const registroProp: RegistroPropagacaoCore = {
    id: propId,
    criadaEm: agoraIso(),
    projetoCore: coreSlug,
    tipo: tipoMensagem,
    publicarRegra: desejaRegra,
    assunto,
    entregas,
    auditoriaCoreId: auditMsg.id,
  };
  gravarJson(arquivoProp, { propagacoes: [registroProp, ...listaAtual].slice(0, 100) });

  return {
    propagacaoId: propId,
    projetoCore: coreSlug,
    totalDestinos: entregas.length,
    publicarRegra: desejaRegra,
    entregas,
    auditoriaCoreId: auditMsg.id,
  };
}
