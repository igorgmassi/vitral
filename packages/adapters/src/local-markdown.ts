import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lerTexto, obterCaminhosProjeto } from '@vitral/core';
import type { BoardAdapter, ConfiguracaoBoard, ItemBoard } from './index.js';

export class AdaptadorLocalMarkdown implements BoardAdapter {
  readonly nome = 'local-markdown';

  async listarItens(config: ConfiguracaoBoard): Promise<ItemBoard[]> {
    const caminhos = obterCaminhosProjeto(config.slugProjeto);
    const candidatos = [
      config.origem ? join(config.caminhoRaiz, config.origem) : '',
      join(config.caminhoRaiz, 'board.md'),
      join(config.caminhoRaiz, 'TODO.md'),
      caminhos.boardMarkdown,
    ].filter(Boolean);

    const arquivo = candidatos.find(c => existsSync(c));
    if (!arquivo) return [];

    const conteudo = lerTexto(arquivo, '');
    const itens: ItemBoard[] = [];
    const linhas = conteudo.split('\n');
    let contador = 1;

    for (const linha of linhas) {
      const check = /^\s*-\s+\[([ xX])\]\s+(.+)$/.exec(linha);
      if (check) {
        const concluido = check[1].toLowerCase() === 'x';
        itens.push({
          id: `MD-${contador}`,
          titulo: check[2].trim(),
          estado: concluido ? 'concluido' : 'aberto',
          origem: 'markdown',
        });
        contador += 1;
      }
    }
    return itens;
  }

  async obterResumo(config: ConfiguracaoBoard): Promise<{ abertos: number; concluidos: number; detalhe: string }> {
    const itens = await this.listarItens(config);
    const abertos = itens.filter(i => i.estado === 'aberto').length;
    const concluidos = itens.filter(i => i.estado === 'concluido').length;
    return {
      abertos,
      concluidos,
      detalhe: `${abertos} aberto(s), ${concluidos} concluído(s) em Markdown local`,
    };
  }
}
