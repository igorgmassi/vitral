import { existsSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { obterCaminhosProjeto } from '@vitral/core';

const MIME_EVIDENCIAS: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

export function resolverArquivoEvidenciaSeguro(
  slugProjeto: string,
  nomeArquivo: string,
  pastaEvidenciasExterna?: string,
): { caminho: string; mime: string } | null {
  const limpo = nomeArquivo.trim().replace(/^\/+/, '');
  if (!limpo || limpo.includes('..') || limpo.includes('\\') || limpo.includes(':')) {
    return null;
  }
  const segmentos = limpo.split('/');
  if (segmentos.some(s => !s || s === '.' || s === '..')) {
    return null;
  }
  const ext = extname(limpo).toLowerCase();
  const mime = MIME_EVIDENCIAS[ext];
  if (!mime) return null;

  const bases: string[] = [];
  if (pastaEvidenciasExterna?.trim()) {
    bases.push(resolve(pastaEvidenciasExterna.trim()));
  }
  bases.push(resolve(obterCaminhosProjeto(slugProjeto).evidenciasDir));

  for (const baseDir of bases) {
    const alvo = resolve(baseDir, ...segmentos);
    if (!alvo.toLowerCase().startsWith(`${baseDir.toLowerCase()}${sep}`)) {
      continue;
    }
    if (existsSync(alvo)) {
      return { caminho: alvo, mime };
    }
  }
  return null;
}
