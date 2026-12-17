import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { lerDocumentoSeguro, listarDocumentosProjeto } from './documentos.js';
import { carregarEstadoProjeto } from './federacao.js';
import { obterCaminhosProjeto } from './paths.js';
import { garantirPasta, sanitizarTexto } from './store.js';
import type {
  ContextPackResultado,
  DocumentoItem,
  ResultadoBuscaMemoria,
  ResumoIndiceMemoria,
  SugestaoConexaoMemoria,
} from './types.js';

const MAX_BYTES_CONTEUDO_INDICE = 65_536;

interface LinhaDocumentoDb {
  id: string;
  origem_idx: number;
  caminho_relativo: string;
  titulo: string;
  categoria: string;
  tags_json: string;
  links_json: string;
  conteudo: string;
  atualizado_em: string;
  hash: string;
  peso_temporal: number;
  embedding_json: string | null;
}

function comBancoProjeto<T>(slug: string, fn: (db: DatabaseSync, caminhoDb: string) => T): T {
  const caminhos = obterCaminhosProjeto(slug);
  garantirPasta(caminhos.raizEstado);
  const db = new DatabaseSync(caminhos.memoriaDb);
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    db.exec(`
      CREATE TABLE IF NOT EXISTS documentos (
        id TEXT PRIMARY KEY,
        origem_idx INTEGER NOT NULL,
        caminho_relativo TEXT NOT NULL,
        titulo TEXT NOT NULL,
        categoria TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        links_json TEXT NOT NULL,
        conteudo TEXT NOT NULL,
        atualizado_em TEXT NOT NULL,
        hash TEXT NOT NULL,
        peso_temporal REAL NOT NULL,
        embedding_json TEXT
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS documentos_fts USING fts5(
        id UNINDEXED,
        titulo,
        caminho_relativo,
        tags,
        conteudo,
        tokenize='unicode61 remove_diacritics 2'
      );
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
    return fn(db, caminhos.memoriaDb);
  } finally {
    db.close();
  }
}

export function calcularPesoTemporal(atualizadoEm: string, caminhoRelativo: string, categoria: string): number {
  const rel = caminhoRelativo.toLowerCase();
  const ms = Date.parse(atualizadoEm);
  const dias = Number.isNaN(ms) ? 0 : Math.max(0, (Date.now() - ms) / 86_400_000);
  const baseDecaimento = Math.max(0.4, Math.min(1.0, 1 / (1 + dias / 90)));

  if (rel.includes('estado-vivo') || rel.endsWith('home.md')) {
    return Math.max(0.92, baseDecaimento);
  }
  if (categoria === 'contrato' || categoria === 'mapa') {
    return Math.max(0.8, baseDecaimento);
  }
  return Number(baseDecaimento.toFixed(4));
}

function extrairTermosLimpos(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(t => t.length >= 2);
}

function similaridadeCosseno(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export function sincronizarIndiceMemoriaProjeto(slug: string): ResumoIndiceMemoria {
  const docs = listarDocumentosProjeto(slug).filter((d: DocumentoItem) => d.extensao === '.md');
  const agora = new Date().toISOString();

  return comBancoProjeto(slug, (db, caminhoDb) => {
    const existentesRows = db.prepare('SELECT id, hash FROM documentos').all() as Array<{ id: string; hash: string }>;
    const hashExistentePorId = new Map(existentesRows.map(r => [r.id, r.hash]));
    const idsAtuais = new Set(docs.map(d => d.id));

    let reindexados = 0;
    let removidos = 0;

    const stmtUpsertDoc = db.prepare(`
      INSERT INTO documentos (
        id, origem_idx, caminho_relativo, titulo, categoria, tags_json, links_json,
        conteudo, atualizado_em, hash, peso_temporal, embedding_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      ON CONFLICT(id) DO UPDATE SET
        origem_idx = excluded.origem_idx,
        caminho_relativo = excluded.caminho_relativo,
        titulo = excluded.titulo,
        categoria = excluded.categoria,
        tags_json = excluded.tags_json,
        links_json = excluded.links_json,
        conteudo = excluded.conteudo,
        atualizado_em = excluded.atualizado_em,
        hash = excluded.hash,
        peso_temporal = excluded.peso_temporal,
        embedding_json = CASE WHEN documentos.hash = excluded.hash THEN documentos.embedding_json ELSE NULL END
    `);
    const stmtDelFts = db.prepare('DELETE FROM documentos_fts WHERE id = ?');
    const stmtInsFts = db.prepare(
      'INSERT INTO documentos_fts (id, titulo, caminho_relativo, tags, conteudo) VALUES (?, ?, ?, ?, ?)',
    );
    const stmtDelDoc = db.prepare('DELETE FROM documentos WHERE id = ?');

    db.exec('BEGIN');
    try {
      for (const existente of existentesRows) {
        if (!idsAtuais.has(existente.id)) {
          stmtDelDoc.run(existente.id);
          stmtDelFts.run(existente.id);
          removidos += 1;
        }
      }

      for (const doc of docs) {
        let textoConteudo = '';
        try {
          const lido = lerDocumentoSeguro(slug, doc.origemIdx, doc.caminhoRelativo);
          textoConteudo = sanitizarTexto((lido.conteudoTexto ?? '').slice(0, MAX_BYTES_CONTEUDO_INDICE), MAX_BYTES_CONTEUDO_INDICE);
        } catch {
          textoConteudo = '';
        }

        const tags = doc.tags ?? [];
        const links = doc.linksInternos ?? [];
        const pesoTemporal = calcularPesoTemporal(doc.atualizadoEm, doc.caminhoRelativo, doc.categoria);
        const hash = createHash('sha256')
          .update(`${doc.titulo}\0${doc.caminhoRelativo}\0${tags.join(',')}\0${links.join(',')}\0${textoConteudo}`)
          .digest('hex');

        if (hashExistentePorId.get(doc.id) === hash) {
          continue;
        }

        stmtUpsertDoc.run(
          doc.id,
          doc.origemIdx,
          doc.caminhoRelativo,
          doc.titulo,
          doc.categoria,
          JSON.stringify(tags),
          JSON.stringify(links),
          textoConteudo,
          doc.atualizadoEm,
          hash,
          pesoTemporal,
        );
        stmtDelFts.run(doc.id);
        stmtInsFts.run(doc.id, doc.titulo, doc.caminhoRelativo, tags.join(' '), textoConteudo);
        reindexados += 1;
      }

      db.exec('COMMIT');
    } catch (erro) {
      db.exec('ROLLBACK');
      throw erro;
    }

    const counts = db
      .prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN embedding_json IS NOT NULL THEN 1 ELSE 0 END) AS vetores FROM documentos')
      .get() as { total: number; vetores: number | null };

    return {
      projeto: slug,
      caminhoDb,
      totalDocumentos: counts?.total ?? 0,
      reindexados,
      removidos,
      comVetores: counts?.vetores ?? 0,
      ultimaIndexacao: agora,
    };
  });
}

export async function sincronizarVetoresOllamaOpcional(
  slug: string,
  opcoes?: { url?: string; modelo?: string },
): Promise<{ gerados: number; disponivel: boolean }> {
  const baseUrl = (opcoes?.url || process.env.VITRAL_OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const modelo = opcoes?.modelo || process.env.VITRAL_OLLAMA_EMBED_MODEL || 'nomic-embed-text';

  sincronizarIndiceMemoriaProjeto(slug);

  const pendentes = comBancoProjeto(slug, db =>
    db
      .prepare('SELECT id, titulo, conteudo FROM documentos WHERE embedding_json IS NULL LIMIT 40')
      .all() as Array<{ id: string; titulo: string; conteudo: string }>,
  );
  if (pendentes.length === 0) {
    return { gerados: 0, disponivel: true };
  }

  let gerados = 0;
  for (const item of pendentes) {
    try {
      const resp = await fetch(`${baseUrl}/api/embeddings`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: modelo,
          prompt: `${item.titulo}\n\n${item.conteudo.slice(0, 2000)}`,
        }),
        signal: AbortSignal.timeout(1500),
      });
      if (!resp.ok) {
        return { gerados, disponivel: false };
      }
      const data = (await resp.json()) as { embedding?: number[] };
      if (Array.isArray(data.embedding) && data.embedding.length > 0) {
        const vetorJson = JSON.stringify(data.embedding);
        comBancoProjeto(slug, db => {
          db.prepare('UPDATE documentos SET embedding_json = ? WHERE id = ?').run(vetorJson, item.id);
        });
        gerados += 1;
      }
    } catch {
      return { gerados, disponivel: false };
    }
  }
  return { gerados, disponivel: true };
}

function parseArrayJson(raw: string): string[] {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function buscarMemoriaProjeto(
  slug: string,
  consulta: string,
  opcoes?: { limite?: number; reindexar?: boolean; vetorConsulta?: number[] },
): ResultadoBuscaMemoria[] {
  const limite = Math.max(1, Math.min(30, opcoes?.limite ?? 10));
  const consultaLimpa = consulta.trim();
  if (!consultaLimpa) return [];

  if (opcoes?.reindexar !== false) {
    sincronizarIndiceMemoriaProjeto(slug);
  }

  const termos = Array.from(new Set(extrairTermosLimpos(consultaLimpa)));
  const ftsQuery = termos.map(t => `"${t}"*`).join(' OR ');

  return comBancoProjeto(slug, db => {
    const resultados = new Map<string, ResultadoBuscaMemoria>();

    if (ftsQuery) {
      try {
        const rows = db
          .prepare(
            `SELECT d.*, bm25(documentos_fts, 4.0, 2.5, 2.0, 1.0) AS rank_bm25,
                    snippet(documentos_fts, 4, '[', ']', '...', 18) AS trecho_fts
             FROM documentos_fts
             JOIN documentos d ON d.id = documentos_fts.id
             WHERE documentos_fts MATCH ?
             ORDER BY rank_bm25 ASC
             LIMIT ?`,
          )
          .all(ftsQuery, limite * 3) as unknown as Array<LinhaDocumentoDb & { rank_bm25: number; trecho_fts: string }>;

        for (const r of rows) {
          const scoreBm25 = 1 / (1 + Math.abs(r.rank_bm25 || 0));
          let bonusVetor = 0;
          if (opcoes?.vetorConsulta && r.embedding_json) {
            try {
              const vec = JSON.parse(r.embedding_json) as number[];
              bonusVetor = Math.max(0, similaridadeCosseno(opcoes.vetorConsulta, vec));
            } catch {
            }
          }
          const scoreFinal = Number((scoreBm25 * 10 * r.peso_temporal + bonusVetor * 8).toFixed(4));
          const trechoBase = (r.trecho_fts || r.conteudo.slice(0, 240)).replace(/\s+/g, ' ').trim();
          resultados.set(r.id, {
            id: r.id,
            origemIdx: r.origem_idx,
            caminhoRelativo: r.caminho_relativo,
            titulo: r.titulo,
            categoria: r.categoria,
            tags: parseArrayJson(r.tags_json),
            linksInternos: parseArrayJson(r.links_json),
            trecho: sanitizarTexto(trechoBase, 280),
            score: scoreFinal,
            pesoTemporal: r.peso_temporal,
            atualizadoEm: r.atualizado_em,
          });
        }
      } catch {
      }
    }

    if (resultados.size === 0) {
      const likeTermo = `%${consultaLimpa.replace(/[%_]/g, '')}%`;
      const fallbackRows = db
        .prepare(
          `SELECT * FROM documentos
           WHERE titulo LIKE ? OR caminho_relativo LIKE ? OR conteudo LIKE ?
           ORDER BY peso_temporal DESC, atualizado_em DESC
           LIMIT ?`,
        )
        .all(likeTermo, likeTermo, likeTermo, limite) as unknown as LinhaDocumentoDb[];

      for (const r of fallbackRows) {
        resultados.set(r.id, {
          id: r.id,
          origemIdx: r.origem_idx,
          caminhoRelativo: r.caminho_relativo,
          titulo: r.titulo,
          categoria: r.categoria,
          tags: parseArrayJson(r.tags_json),
          linksInternos: parseArrayJson(r.links_json),
          trecho: sanitizarTexto(r.conteudo.slice(0, 240).replace(/\s+/g, ' ').trim(), 280),
          score: Number((r.peso_temporal * 3).toFixed(4)),
          pesoTemporal: r.peso_temporal,
          atualizadoEm: r.atualizado_em,
        });
      }
    }

    return Array.from(resultados.values())
      .sort((a, b) => b.score - a.score || b.atualizadoEm.localeCompare(a.atualizadoEm))
      .slice(0, limite);
  });
}

const STOPWORDS_CONEXOES = new Set([
  'para',
  'como',
  'sobre',
  'entre',
  'com',
  'sem',
  'dos',
  'das',
  'que',
  'por',
  'uma',
  'aos',
  'nas',
  'nos',
  'nao',
  'via',
  'readme',
  'home',
  'doc',
  'docs',
  'projeto',
  'geral',
  'estado',
  'vivo',
  'nota',
  'notas',
  'documento',
]);

function normalizarNomeNota(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.md$/i, '')
    .replace(/[\s_]+/g, '-');
}

export function sugerirConexoesMemoria(slug: string, limite = 8): SugestaoConexaoMemoria[] {
  sincronizarIndiceMemoriaProjeto(slug);

  return comBancoProjeto(slug, db => {
    const rows = db
      .prepare('SELECT id, caminho_relativo, titulo, tags_json, links_json FROM documentos LIMIT 150')
      .all() as Array<{ id: string; caminho_relativo: string; titulo: string; tags_json: string; links_json: string }>;

    const preparados = rows.map(r => {
      const tags = parseArrayJson(r.tags_json);
      const links = parseArrayJson(r.links_json).map(normalizarNomeNota);
      const baseFolha = normalizarNomeNota(r.caminho_relativo.split('/').pop() ?? r.titulo);
      const termos = new Set(
        [...extrairTermosLimpos(r.titulo), ...tags.flatMap(extrairTermosLimpos)].filter(
          t => t.length >= 3 && !STOPWORDS_CONEXOES.has(t),
        ),
      );
      return {
        id: r.id,
        titulo: r.titulo,
        folha: baseFolha,
        tituloNorm: normalizarNomeNota(r.titulo),
        linksSet: new Set(links),
        termos,
      };
    });

    const sugestoes: SugestaoConexaoMemoria[] = [];
    for (let i = 0; i < preparados.length; i += 1) {
      for (let j = i + 1; j < preparados.length; j += 1) {
        const a = preparados[i];
        const b = preparados[j];
        const jaLigados =
          a.linksSet.has(b.folha) ||
          a.linksSet.has(b.tituloNorm) ||
          b.linksSet.has(a.folha) ||
          b.linksSet.has(a.tituloNorm);
        if (jaLigados) continue;

        const comuns: string[] = [];
        for (const t of a.termos) {
          if (b.termos.has(t)) comuns.push(t);
        }
        if (comuns.length < 2) continue;

        sugestoes.push({
          origemId: a.id,
          origemTitulo: a.titulo,
          destinoId: b.id,
          destinoTitulo: b.titulo,
          termosComuns: comuns.slice(0, 6),
          afinidade: comuns.length,
        });
      }
    }

    return sugestoes
      .sort((x, y) => y.afinidade - x.afinidade || x.origemTitulo.localeCompare(y.origemTitulo))
      .slice(0, Math.max(1, Math.min(20, limite)));
  });
}

export function montarContextPack(
  slug: string,
  opcoes?: { ordemId?: string; consulta?: string; limiteTokens?: number },
): ContextPackResultado {
  const estado = carregarEstadoProjeto(slug);
  const limiteTokens = Math.max(400, Math.min(8000, opcoes?.limiteTokens ?? 2000));
  const maxChars = limiteTokens * 4;

  const ordemAlvo = opcoes?.ordemId
    ? estado.ordens.find(o => o.id.toUpperCase() === opcoes.ordemId!.trim().toUpperCase())
    : undefined;
  if (opcoes?.ordemId && !ordemAlvo) {
    throw new Error(`Ordem não encontrada para Context Pack: ${opcoes.ordemId}`);
  }

  const consultaPartes: string[] = [];
  if (opcoes?.consulta?.trim()) consultaPartes.push(opcoes.consulta.trim());
  if (ordemAlvo) {
    consultaPartes.push(ordemAlvo.titulo, ...ordemAlvo.repositorios, ordemAlvo.branch, ordemAlvo.escopo);
  }
  if (consultaPartes.length === 0) {
    consultaPartes.push(estado.manifesto.projeto.nome, ...estado.manifesto.projeto.stacks);
  }
  const consultaEfetiva = sanitizarTexto(consultaPartes.filter(Boolean).join(' '), 400);

  const encontrados = buscarMemoriaProjeto(slug, consultaEfetiva, { limite: 6, reindexar: true });
  const sugestoes = sugerirConexoesMemoria(slug, 4);

  const blocos: string[] = [
    `# Context Pack — ${estado.manifesto.projeto.nome} (\`${slug}\`)`,
    ordemAlvo
      ? `- **Ordem:** \`${ordemAlvo.id}\` (${ordemAlvo.status} · ${ordemAlvo.complexidade}) — ${ordemAlvo.titulo}`
      : `- **Consulta:** ${consultaEfetiva}`,
    `- **Regra vigente:** \`${estado.registro.ultimaVersaoRegras}\` | **Repositórios:** ${ordemAlvo?.repositorios.join(', ') || estado.manifesto.repositorios.map(r => r.nome).join(', ') || '-'}`,
    '',
  ];

  if (ordemAlvo?.escopo) {
    blocos.push('## Escopo da Ordem', '', sanitizarTexto(ordemAlvo.escopo, 800), '');
  }

  if (estado.changelog.length > 0) {
    blocos.push('## Regras Recentes', '');
    for (const r of estado.changelog.slice(0, 3)) {
      blocos.push(`- **${r.versao}** (${r.data}): ${r.resumo}`);
    }
    blocos.push('');
  }

  blocos.push('## Documentos Relevantes (Memória SQLite FTS5)', '');
  if (encontrados.length === 0) {
    blocos.push('_Nenhum documento indexado correspondeu diretamente à consulta._');
  } else {
    for (const doc of encontrados) {
      const linhaDoc = `- **${doc.titulo}** (\`${doc.caminhoRelativo}\`, score ${doc.score}) — ${doc.trecho}`;
      if (blocos.join('\n').length + linhaDoc.length > maxChars - 300) break;
      blocos.push(linhaDoc);
    }
  }

  if (sugestoes.length > 0) {
    blocos.push('', '## Conexões Semânticas Sugeridas', '');
    for (const s of sugestoes.slice(0, 3)) {
      blocos.push(`- [[${s.origemTitulo}]] ↔ [[${s.destinoTitulo}]] (termos: ${s.termosComuns.join(', ')})`);
    }
  }

  const resumoTexto = blocos.join('\n').slice(0, maxChars);
  return {
    projeto: slug,
    ordemId: ordemAlvo?.id ?? null,
    consulta: consultaEfetiva,
    tokensEstimados: Math.ceil(resumoTexto.length / 4),
    documentos: encontrados,
    conexoesSugeridas: sugestoes,
    regrasVigente: estado.registro.ultimaVersaoRegras,
    resumoTexto,
  };
}

export function registrarEventoReplay(
  slug: string,
  evento: { tipo: string; alvo: string; resumo: string; payload?: Record<string, unknown> },
): void {
  comBancoProjeto(slug, db => {
    db.prepare(
      'INSERT INTO eventos_replay (criado_em, tipo, alvo, resumo, payload_json) VALUES (?, ?, ?, ?, ?)',
    ).run(
      new Date().toISOString(),
      sanitizarTexto(evento.tipo, 40),
      sanitizarTexto(evento.alvo, 80),
      sanitizarTexto(evento.resumo, 240),
      sanitizarTexto(JSON.stringify(evento.payload ?? {}), 2000),
    );
  });
}

export function registrarEventoReplaySilencioso(
  slug: string,
  evento: { tipo: string; alvo: string; resumo: string; payload?: Record<string, unknown> },
): void {
  try {
    registrarEventoReplay(slug, evento);
  } catch {
  }
}
