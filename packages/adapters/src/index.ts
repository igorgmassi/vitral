import type { TipoAdaptadorBoard } from '@vitral/core';
import { AdaptadorGitHubCli } from './github-cli.js';
import { AdaptadorLocalMarkdown } from './local-markdown.js';

export interface ConfiguracaoBoard {
  slugProjeto: string;
  caminhoRaiz: string;
  adaptador: TipoAdaptadorBoard;
  origem?: string;
}

export interface ItemBoard {
  id: string;
  titulo: string;
  estado: 'aberto' | 'concluido';
  url?: string;
  origem: string;
}

export interface BoardAdapter {
  readonly nome: string;
  listarItens(config: ConfiguracaoBoard): Promise<ItemBoard[]>;
  obterResumo(config: ConfiguracaoBoard): Promise<{ abertos: number; concluidos: number; detalhe: string }>;
}

export function criarAdaptadorBoard(tipo: TipoAdaptadorBoard): BoardAdapter {
  if (tipo === 'github') {
    return new AdaptadorGitHubCli();
  }
  return new AdaptadorLocalMarkdown();
}

export { AdaptadorGitHubCli, AdaptadorLocalMarkdown };
