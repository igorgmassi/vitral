import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export interface CaminhosProjeto {
  raizEstado: string;
  manifestoInterno: string;
  registroTimes: string;
  ordensDir: string;
  ordensIndice: string;
  aprovacoes: string;
  regrasChangelog: string;
  muralIndice: string;
  mensagensDir: string;
  evidenciasDir: string;
  boardMarkdown: string;
  preferencias: string;
  memoriaDb: string;
}

export function obterVitralHome(): string {
  const custom = process.env.VITRAL_HOME?.trim();
  if (custom) return resolve(custom);
  return join(homedir(), '.vitral');
}

export function obterArquivoIndiceProjetos(): string {
  return join(obterVitralHome(), 'projetos.json');
}

export function obterArquivoConfigGlobal(): string {
  return join(obterVitralHome(), 'config.json');
}

export function obterArquivoAuthGlobal(): string {
  return join(obterVitralHome(), 'auth.json');
}

export function obterArquivoNotificacoesGlobal(): string {
  return join(obterVitralHome(), 'notificacoes.json');
}

export function obterPastaProjetos(): string {
  return join(obterVitralHome(), 'projetos');
}

export function normalizarSlug(texto: string): string {
  const limpo = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return limpo || 'projeto';
}

export function obterCaminhosProjeto(slug: string): CaminhosProjeto {
  const raizEstado = join(obterPastaProjetos(), normalizarSlug(slug));
  return {
    raizEstado,
    manifestoInterno: join(raizEstado, 'projeto.json'),
    registroTimes: join(raizEstado, 'registro-times.json'),
    ordensDir: join(raizEstado, 'ordens'),
    ordensIndice: join(raizEstado, 'ordens', 'indice.json'),
    aprovacoes: join(raizEstado, 'aprovacoes.json'),
    regrasChangelog: join(raizEstado, 'regras-changelog.md'),
    muralIndice: join(raizEstado, 'mural.md'),
    mensagensDir: join(raizEstado, 'mensagens'),
    evidenciasDir: join(raizEstado, 'evidencias'),
    boardMarkdown: join(raizEstado, 'board.md'),
    preferencias: join(raizEstado, 'preferencias.json'),
    memoriaDb: join(raizEstado, 'vitral.db'),
  };
}
