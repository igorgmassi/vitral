import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { carregarManifestoProjeto } from './federacao.js';
import { obterCaminhosProjeto } from './paths.js';
import { sanitizarTexto } from './store.js';
import type { DocumentoItem } from './types.js';

const EXTENSOES_SUPORTADAS = new Set<DocumentoItem['extensao']>([
  '.md',
  '.html',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.svg',
  '.json',
]);

const PASTAS_IGNORADAS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'backups',
  'evidencias',
  'federacao',
  'ferramentas',
  'kit-claude',
  'rascunhos-us',
]);

const MAX_BYTES_INDEXAR_MD = 262_144;

function extrairMetadadosMarkdown(conteudo: string): { linksInternos: string[]; tags: string[] } {
  const texto = conteudo.replace(/\r\n/g, '\n');
  const tagsSet = new Set<string>();
  const linksSet = new Set<string>();

  let corpo = texto;
  const fmMatch = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(texto);
  if (fmMatch) {
    const yaml = fmMatch[1];
    corpo = texto.slice(fmMatch[0].length);
    const linhasFm = yaml.split('\n');
    let emListaTags = false;
    for (const ln of linhasFm) {
      const mInline = /^tags:\s*\[([^\]]*)\]/i.exec(ln.trim());
      if (mInline) {
        for (const item of mInline[1].split(',')) {
          const t = item.trim().replace(/^['"#]+|['"]+$/g, '').toLowerCase();
          if (t) tagsSet.add(t);
        }
        emListaTags = false;
        continue;
      }
      if (/^tags:\s*$/i.test(ln.trim())) {
        emListaTags = true;
        continue;
      }
      if (emListaTags) {
        const mItem = /^\s*-\s+(.+)$/.exec(ln);
        if (mItem) {
          const t = mItem[1].trim().replace(/^['"#]+|['"]+$/g, '').toLowerCase();
          if (t) tagsSet.add(t);
          continue;
        }
        if (/^[a-z0-9_-]+:/i.test(ln.trim())) {
          emListaTags = false;
        }
      }
    }
  }

  const semCodigo = corpo.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]+`/g, '');
  for (const m of semCodigo.matchAll(/\[\[([^\]]+)\]\]/g)) {
    const bruto = (m[1] ?? '').split('|')[0]?.split('#')[0]?.trim() ?? '';
    if (bruto) linksSet.add(bruto);
  }
  for (const m of semCodigo.matchAll(/(?:^|[\s(])#([a-zA-Z0-9_-]{2,40})\b/g)) {
    const tag = (m[1] ?? '').toLowerCase();
    if (tag && !/^\d+$/.test(tag)) tagsSet.add(tag);
  }

  return {
    linksInternos: Array.from(linksSet),
    tags: Array.from(tagsSet),
  };
}

const MIME_DOCUMENTOS: Record<string, string> = {
  '.md': 'text/markdown; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

function classificarCategoria(caminhoRelativo: string): DocumentoItem['categoria'] {
  const lower = caminhoRelativo.toLowerCase();
  if (lower.includes('contrato')) return 'contrato';
  if (lower.includes('pendencia') || lower.includes('deploy') || lower.includes('release')) return 'pendencia';
  if (lower.includes('mapa') || lower.includes('arquitetura') || lower.includes('diagram')) return 'mapa';
  if (
    lower.includes('checkpoint') ||
    lower.includes('quadro') ||
    lower.includes('resumo') ||
    lower.includes('banco-conhecimento') ||
    lower.includes('comece')
  ) {
    return 'checkpoint';
  }
  return 'documento';
}

function resolverRaizesDocumentos(slug: string): string[] {
  const manifesto = carregarManifestoProjeto(slug);
  const configuradas = (manifesto.fontesExternas?.pastasDocumentos ?? [])
    .map(p => resolve(p))
    .filter(p => existsSync(p));
  if (configuradas.length > 0) return configuradas;

  const caminhos = obterCaminhosProjeto(slug);
  return existsSync(caminhos.raizEstado) ? [resolve(caminhos.raizEstado)] : [];
}

function coletarDocsNaPasta(
  pastaAtual: string,
  pastaRaiz: string,
  origemIdx: number,
  profundidade: number,
  itens: DocumentoItem[],
  caminhosVistos: Set<string>,
  outrasRaizes: Set<string>,
): void {
  if (!existsSync(pastaAtual)) return;
  let entradas: string[];
  try {
    entradas = readdirSync(pastaAtual);
  } catch {
    return;
  }

  for (const nome of entradas) {
    if (nome.startsWith('.')) continue;
    const full = resolve(join(pastaAtual, nome));
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }

    if (st.isDirectory()) {
      if (PASTAS_IGNORADAS.has(nome.toLowerCase())) continue;
      if (outrasRaizes.has(full)) continue;
      if (profundidade < 2) {
        coletarDocsNaPasta(full, pastaRaiz, origemIdx, profundidade + 1, itens, caminhosVistos, outrasRaizes);
      }
      continue;
    }

    if (!st.isFile() || caminhosVistos.has(full)) continue;
    const ext = extname(nome).toLowerCase() as DocumentoItem['extensao'];
    if (!EXTENSOES_SUPORTADAS.has(ext)) continue;
    caminhosVistos.add(full);

    let linksInternos: string[] | undefined;
    let tags: string[] | undefined;
    if (ext === '.md' && st.size <= MAX_BYTES_INDEXAR_MD) {
      try {
        const meta = extrairMetadadosMarkdown(readFileSync(full, 'utf8'));
        if (meta.linksInternos.length > 0) linksInternos = meta.linksInternos;
        if (meta.tags.length > 0) tags = meta.tags;
      } catch {
      }
    }

    const rel = full.slice(pastaRaiz.length).replace(/^[/\\]+/, '').replace(/\\/g, '/');
    itens.push({
      id: `${origemIdx}:${rel}`,
      origemIdx,
      caminhoRelativo: rel,
      nome,
      titulo: nome.replace(ext, '').replace(/[-_]+/g, ' '),
      extensao: ext,
      categoria: classificarCategoria(rel),
      tamanhoBytes: st.size,
      atualizadoEm: st.mtime.toISOString(),
      ...(linksInternos ? { linksInternos } : {}),
      ...(tags ? { tags } : {}),
    });
  }
}

export function listarDocumentosProjeto(slug: string): DocumentoItem[] {
  const manifesto = carregarManifestoProjeto(slug);
  const temConfiguradas = (manifesto.fontesExternas?.pastasDocumentos ?? []).length > 0;
  const itens: DocumentoItem[] = [];

  if (temConfiguradas) {
    const raizes = resolverRaizesDocumentos(slug);
    const caminhosVistos = new Set<string>();
    raizes.forEach((raiz, idx) => {
      const outras = new Set(raizes.filter((_, j) => j !== idx));
      coletarDocsNaPasta(raiz, raiz, idx, 0, itens, caminhosVistos, outras);
    });
  } else {
    const caminhos = obterCaminhosProjeto(slug);
    const internos = [
      { nome: 'board.md', full: caminhos.boardMarkdown },
      { nome: 'regras-changelog.md', full: caminhos.regrasChangelog },
    ];
    for (const arq of internos) {
      if (!existsSync(arq.full)) continue;
      try {
        const st = statSync(arq.full);
        if (!st.isFile()) continue;
        itens.push({
          id: `0:${arq.nome}`,
          origemIdx: 0,
          caminhoRelativo: arq.nome,
          nome: arq.nome,
          titulo: arq.nome.replace('.md', '').replace(/[-_]+/g, ' '),
          extensao: '.md',
          categoria: classificarCategoria(arq.nome),
          tamanhoBytes: st.size,
          atualizadoEm: st.mtime.toISOString(),
        });
      } catch {
      }
    }
  }

  itens.sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm) || a.nome.localeCompare(b.nome));
  return itens;
}

export interface DocumentoLido {
  caminho: string;
  mime: string;
  tipo: 'markdown' | 'html' | 'json' | 'imagem';
  conteudoTexto?: string;
}

export function lerDocumentoSeguro(
  slug: string,
  origemIdx: number,
  caminhoRelativo: string,
): DocumentoLido {
  const raizes = resolverRaizesDocumentos(slug);
  if (!Number.isInteger(origemIdx) || origemIdx < 0 || origemIdx >= raizes.length) {
    throw new Error(`Origem de documento inválida: ${origemIdx}`);
  }
  const limpo = caminhoRelativo.trim().replace(/^\/+/, '');
  if (!limpo || limpo.includes('..') || limpo.includes('\\') || limpo.includes(':')) {
    throw new Error('Caminho de documento inválido');
  }
  const segmentos = limpo.split('/');
  if (segmentos.some(s => !s || s === '.' || s === '..')) {
    throw new Error('Segmento de caminho inválido');
  }

  const ext = extname(limpo).toLowerCase() as DocumentoItem['extensao'];
  if (!EXTENSOES_SUPORTADAS.has(ext)) {
    throw new Error(`Extensão não suportada: ${ext}`);
  }

  const baseDir = raizes[origemIdx];
  const alvo = resolve(baseDir, ...segmentos);
  if (!alvo.toLowerCase().startsWith(`${baseDir.toLowerCase()}${sep}`)) {
    throw new Error('Acesso fora da pasta autorizada');
  }
  if (!existsSync(alvo) || !statSync(alvo).isFile()) {
    throw new Error(`Documento não encontrado: ${limpo}`);
  }

  const mime = MIME_DOCUMENTOS[ext] ?? 'application/octet-stream';
  if (ext === '.md') {
    return {
      caminho: alvo,
      mime,
      tipo: 'markdown',
      conteudoTexto: sanitizarTexto(readFileSync(alvo, 'utf8'), 128000),
    };
  }
  if (ext === '.json') {
    return {
      caminho: alvo,
      mime,
      tipo: 'json',
      conteudoTexto: sanitizarTexto(readFileSync(alvo, 'utf8'), 128000),
    };
  }
  if (ext === '.html') {
    return {
      caminho: alvo,
      mime,
      tipo: 'html',
    };
  }
  return {
    caminho: alvo,
    mime,
    tipo: 'imagem',
  };
}
