import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { BoardAdapter, ConfiguracaoBoard, ItemBoard } from './index.js';

const execFileAsync = promisify(execFile);

interface GhIssueRow {
  number: number;
  title: string;
  state: string;
  url: string;
}

export class AdaptadorGitHubCli implements BoardAdapter {
  readonly nome = 'github';

  async listarItens(config: ConfiguracaoBoard): Promise<ItemBoard[]> {
    const args = ['issue', 'list', '--limit', '20', '--json', 'number,title,state,url'];
    if (config.origem && config.origem.includes('/')) {
      args.push('--repo', config.origem);
    }
    try {
      const { stdout } = await execFileAsync('gh', args, {
        cwd: config.caminhoRaiz,
        timeout: 4000,
        encoding: 'utf8',
      });
      const rows = JSON.parse(stdout) as GhIssueRow[];
      return rows.map(r => ({
        id: `#${r.number}`,
        titulo: r.title,
        estado: r.state.toLowerCase() === 'closed' ? 'concluido' : 'aberto',
        url: r.url,
        origem: 'github',
      }));
    } catch {
      return [];
    }
  }

  async obterResumo(config: ConfiguracaoBoard): Promise<{ abertos: number; concluidos: number; detalhe: string }> {
    try {
      const itens = await this.listarItens(config);
      if (itens.length === 0) {
        return { abertos: 0, concluidos: 0, detalhe: 'Sem issues abertas ou gh CLI indisponível' };
      }
      const abertos = itens.filter(i => i.estado === 'aberto').length;
      const concluidos = itens.filter(i => i.estado === 'concluido').length;
      return { abertos, concluidos, detalhe: `${abertos} issue(s) abertas via gh CLI` };
    } catch {
      return { abertos: 0, concluidos: 0, detalhe: 'gh CLI indisponível' };
    }
  }
}
