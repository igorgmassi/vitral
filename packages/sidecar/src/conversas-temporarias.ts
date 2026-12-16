import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sanitizarTexto, type NoEquipe } from '@vitral/core';

export interface ProjetoParaDescobertaTemporaria {
  slug: string;
  nosFixos: NoEquipe[];
  caminhosRepos: string[];
  versaoRegras: string;
}

export interface OpcoesDescobertaTemporarias {
  projetos: ProjetoParaDescobertaTemporaria[];
  dbPath?: string;
  agoraMs?: number;
  janelaRecenteHoras?: number;
  janelaTempExplicitaHoras?: number;
  limitePorProjeto?: number;
}

interface LinhaResumoConversa {
  conversation_id: string;
  title: string | null;
  preview: string | null;
  last_modified_time: string | null;
  workspace_uris: string | null;
  status: string | null;
  project_id: string | null;
  parent_conversation_id: string | null;
  killed: number | null;
}

const REGEX_TEMP_TITULO = /\b(temp-|tmp-|tempor[aá]ri[oa])/i;
const REGEX_TAG_ID_TEMP = /\(\s*((?:temp|tmp)-[a-z0-9._-]+)\s*\)|\b((?:temp|tmp)-[a-z0-9._-]+)/i;

export function caminhoDbAntigravityPadrao(): string {
  return join(homedir(), '.gemini', 'antigravity', 'conversation_summaries.db');
}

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

function projectIdValido(pid: string | null | undefined): string | null {
  const v = String(pid ?? '').trim();
  if (!v || v.startsWith('outside-')) return null;
  return v;
}

function normalizarCaminhoComparacao(raw: string): string {
  let texto = String(raw ?? '').trim();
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

function workspaceCasaComProjeto(workspaceRaw: string | null, caminhosNormalizados: Set<string>): boolean {
  if (!workspaceRaw || caminhosNormalizados.size === 0) return false;
  let lista: string[] = [];
  try {
    const parsed = JSON.parse(workspaceRaw);
    if (Array.isArray(parsed)) lista = parsed.map(x => String(x));
  } catch {
    lista = [workspaceRaw];
  }
  for (const item of lista) {
    const norm = normalizarCaminhoComparacao(item);
    if (!norm) continue;
    for (const alvo of caminhosNormalizados) {
      if (norm === alvo || norm.startsWith(`${alvo}/`) || alvo.startsWith(`${norm}/`)) {
        return true;
      }
    }
  }
  return false;
}

function extrairIdTemporario(cid: string, title: string, idsUsados: Set<string>): string {
  const match = REGEX_TAG_ID_TEMP.exec(title);
  const candidatoBruto = (match?.[1] || match?.[2] || '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 48);
  const base = candidatoBruto || `temp-${cid.slice(0, 8)}`;
  if (!idsUsados.has(base)) {
    idsUsados.add(base);
    return base;
  }
  const comSufixo = `${base.slice(0, 39)}-${cid.slice(0, 8)}`;
  idsUsados.add(comSufixo);
  return comSufixo;
}

export function descobrirConversasTemporarias(opcoes: OpcoesDescobertaTemporarias): Map<string, NoEquipe[]> {
  const resultado = new Map<string, NoEquipe[]>();
  for (const proj of opcoes.projetos) {
    resultado.set(proj.slug, []);
  }
  if (opcoes.projetos.length === 0) return resultado;

  const dbPath = opcoes.dbPath ?? caminhoDbAntigravityPadrao();
  if (!existsSync(dbPath)) return resultado;

  const agoraMs = opcoes.agoraMs ?? Date.now();
  const janelaRecenteMs = (opcoes.janelaRecenteHoras ?? 24) * 3_600_000;
  const janelaTempExplicitaMs = (opcoes.janelaTempExplicitaHoras ?? 72) * 3_600_000;
  const limitePorProjeto = opcoes.limitePorProjeto ?? 8;

  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });

    const tabelas = new Set(
      (db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all() as Array<{ name: string }>).map(
        r => r.name,
      ),
    );
    if (!tabelas.has('conversation_summaries')) return resultado;

    const temFts = tabelas.has('conversations_fts');

    const cidsFixosGlobais = new Set<string>();
    const cidsFixosPorSlug = new Map<string, string[]>();
    const caminhosPorSlug = new Map<string, Set<string>>();

    for (const proj of opcoes.projetos) {
      const cids: string[] = [];
      for (const no of proj.nosFixos) {
        const cid = no.conversationId?.trim();
        if (cid) {
          cids.push(cid);
          cidsFixosGlobais.add(cid);
        }
      }
      cidsFixosPorSlug.set(proj.slug, cids);
      caminhosPorSlug.set(
        proj.slug,
        new Set(proj.caminhosRepos.map(normalizarCaminhoComparacao).filter(Boolean)),
      );
    }

    const allFixed = Array.from(cidsFixosGlobais);
    const projectIdPorCid = new Map<string, string>();
    if (allFixed.length > 0) {
      const placeholders = allFixed.map(() => '?').join(',');
      const rowsFixas = db
        .prepare(`SELECT conversation_id, project_id FROM conversation_summaries WHERE conversation_id IN (${placeholders})`)
        .all(...allFixed) as Array<{ conversation_id: string; project_id: string | null }>;
      for (const r of rowsFixas) {
        const pid = projectIdValido(r.project_id);
        if (pid) projectIdPorCid.set(r.conversation_id, pid);
      }
    }

    const slugPorProjectId = new Map<string, string>();
    for (const proj of opcoes.projetos) {
      const contagem = new Map<string, number>();
      for (const cid of cidsFixosPorSlug.get(proj.slug) ?? []) {
        const pid = projectIdPorCid.get(cid);
        if (pid) contagem.set(pid, (contagem.get(pid) ?? 0) + 1);
      }
      let melhorPid: string | null = null;
      let melhorQtd = 0;
      for (const [pid, qtd] of contagem.entries()) {
        if (qtd > melhorQtd) {
          melhorPid = pid;
          melhorQtd = qtd;
        }
      }
      if (melhorPid && !slugPorProjectId.has(melhorPid)) {
        slugPorProjectId.set(melhorPid, proj.slug);
      }
    }

    const sqlCandidatas = temFts
      ? `SELECT cs.conversation_id, cs.title, cs.preview, cs.last_modified_time, cs.workspace_uris,
                cs.status, cs.project_id, cs.parent_conversation_id, cs.killed
         FROM conversation_summaries cs
         LEFT JOIN (
           SELECT conversation_id, MAX(archived) AS arch
           FROM conversations_fts
           GROUP BY conversation_id
         ) f ON f.conversation_id = cs.conversation_id
         WHERE (cs.parent_conversation_id IS NULL OR cs.parent_conversation_id = '')
           AND (cs.killed IS NULL OR cs.killed = 0)
           AND COALESCE(f.arch, 0) = 0
         ORDER BY cs.last_modified_time DESC`
      : `SELECT conversation_id, title, preview, last_modified_time, workspace_uris,
                status, project_id, parent_conversation_id, killed
         FROM conversation_summaries
         WHERE (parent_conversation_id IS NULL OR parent_conversation_id = '')
           AND (killed IS NULL OR killed = 0)
         ORDER BY last_modified_time DESC`;

    const candidatas = db.prepare(sqlCandidatas).all() as unknown as LinhaResumoConversa[];
    const projetoPorSlug = new Map(opcoes.projetos.map(p => [p.slug, p]));
    const candidatosPorSlug = new Map<string, Array<{ linha: LinhaResumoConversa; running: boolean; ms: number; iso: string }>>();

    for (const row of candidatas) {
      const cid = String(row.conversation_id ?? '').trim();
      if (!cid || cidsFixosGlobais.has(cid)) continue;

      const pid = projectIdValido(row.project_id);
      let slugDestino = pid ? slugPorProjectId.get(pid) : undefined;
      if (!slugDestino && !pid) {
        for (const proj of opcoes.projetos) {
          const caminhos = caminhosPorSlug.get(proj.slug);
          if (caminhos && workspaceCasaComProjeto(row.workspace_uris, caminhos)) {
            slugDestino = proj.slug;
            break;
          }
        }
      }
      if (!slugDestino) continue;

      const statusUpper = String(row.status ?? '').trim().toUpperCase();
      const running = statusUpper === 'CASCADE_RUN_STATUS_RUNNING' || statusUpper === 'RUNNING';
      const { ms, iso } = parseTimestampIsoMs(row.last_modified_time);
      const idadeMs = ms > 0 ? Math.max(0, agoraMs - ms) : Number.POSITIVE_INFINITY;
      const titulo = String(row.title ?? '').trim();
      const tempExplicito = REGEX_TEMP_TITULO.test(titulo);

      const relevante = running || (tempExplicito && idadeMs <= janelaTempExplicitaMs) || idadeMs <= janelaRecenteMs;
      if (!relevante) continue;

      const lista = candidatosPorSlug.get(slugDestino) ?? [];
      lista.push({ linha: row, running, ms, iso });
      candidatosPorSlug.set(slugDestino, lista);
    }

    for (const [slug, lista] of candidatosPorSlug.entries()) {
      const proj = projetoPorSlug.get(slug);
      if (!proj) continue;

      lista.sort((a, b) => {
        if (a.running !== b.running) return a.running ? -1 : 1;
        return b.ms - a.ms;
      });

      const idsUsados = new Set<string>(proj.nosFixos.map(n => n.id));
      const nosTemps: NoEquipe[] = [];

      for (const item of lista.slice(0, limitePorProjeto)) {
        const { linha, running, iso } = item;
        const cid = String(linha.conversation_id).trim();
        const tituloBruto = String(linha.title ?? '').trim();
        const id = extrairIdTemporario(cid, tituloBruto, idsUsados);
        const nome = sanitizarTexto(tituloBruto || `Sessão ${cid.slice(0, 8)}`, 80);
        const resumoRaw = String(linha.preview ?? '').trim() || tituloBruto || 'Sessão temporária ativa no projeto';

        nosTemps.push({
          id,
          tipo: 'temporario',
          temporario: true,
          origemDescoberta: 'antigravity',
          nome,
          papel: 'Sessão temporária (descoberta automática)',
          prefixoWorktree: 'efêmera',
          estado: running ? 'RUNNING' : 'IDLE',
          modelo: '-',
          complexidade: 'media',
          ordemAtual: null,
          faseAtual: running ? 'em andamento' : 'temporária',
          worktree: '-',
          syncRegras: proj.versaoRegras,
          conversationId: cid,
          swarmId: null,
          resumo: sanitizarTexto(resumoRaw, 200),
          tituloConversa: sanitizarTexto(tituloBruto || nome, 120),
          ultimaAtividade: iso || new Date(agoraMs).toISOString(),
        });
      }

      resultado.set(slug, nosTemps);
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
