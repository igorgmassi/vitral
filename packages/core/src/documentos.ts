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
]);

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
    const full = join(pastaAtual, nome);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }

    if (st.isDirectory()) {
      if (PASTAS_IGNORADAS.has(nome.toLowerCase())) continue;
      if (profundidade < 1) {
        coletarDocsNaPasta(full, pastaRaiz, origemIdx, profundidade + 1, itens);
      }
      continue;
    }

    if (!st.isFile()) continue;
    const ext = extname(nome).toLowerCase() as DocumentoItem['extensao'];
    if (!EXTENSOES_SUPORTADAS.has(ext)) continue;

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
    });
  }
}

export function listarDocumentosProjeto(slug: string): DocumentoItem[] {
  const manifesto = carregarManifestoProjeto(slug);
  const temConfiguradas = (manifesto.fontesExternas?.pastasDocumentos ?? []).length > 0;
  const itens: DocumentoItem[] = [];

  if (temConfiguradas) {
    const raizes = resolverRaizesDocumentos(slug);
    raizes.forEach((raiz, idx) => {
      coletarDocsNaPasta(raiz, raiz, idx, 0, itens);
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
