import { existsSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { carregarEstadoProjeto } from './federacao.js';
import { garantirPasta, gravarTexto, sanitizarTexto } from './store.js';
import type { EstadoProjetoCompleto, Ordem, ProjetoManifesto } from './types.js';

const STATUS_ATIVOS_ORDEM = new Set(['despachada', 'aceita', 'em_andamento', 'em_revisao', 'bloqueada']);

export interface DestinoObsidianResolvido {
  pasta: string;
  arquivoRelativo: string;
  caminhoCompleto: string;
}

export interface ResultadoSyncObsidian {
  sincronizado: boolean;
  slug: string;
  caminho?: string;
  motivo?: string;
}

function sanitizarCelulaTabela(texto: string, limite = 120): string {
  return sanitizarTexto(texto, limite).replace(/\|/g, '/').replace(/[\r\n]+/g, ' ').trim() || '-';
}

function formatarDataHoraPtBr(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  try {
    return dt
      .toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
      .replace(',', '');
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function resolverDestinoObsidian(manifesto: ProjetoManifesto): DestinoObsidianResolvido | null {
  const fontes = manifesto.fontesExternas;
  if (!fontes) return null;

  let pastaBase = fontes.pastaObsidian?.trim() || '';
  if (!pastaBase && Array.isArray(fontes.pastasDocumentos)) {
    for (const candidato of fontes.pastasDocumentos) {
      const abs = resolve(candidato);
      if (!existsSync(abs)) continue;
      if (existsSync(join(abs, '.obsidian')) || existsSync(join(abs, 'Home.md'))) {
        pastaBase = abs;
        break;
      }
    }
  }
  if (!pastaBase) return null;

  const pastaAbs = resolve(pastaBase);
  const relBruto = (fontes.arquivoEstadoObsidian?.trim() || `Estado-Vivo-${manifesto.projeto.slug}.md`).replace(
    /\\/g,
    '/',
  );
  if (isAbsolute(relBruto) || relBruto.startsWith('/')) {
    return null;
  }

  const relNormalizado = normalize(relBruto).replace(/^[/\\]+/, '');
  const caminhoCompleto = resolve(pastaAbs, relNormalizado);
  const relVerificado = relative(pastaAbs, caminhoCompleto);
  if (!relVerificado || relVerificado === '..' || relVerificado.startsWith(`..${sep}`) || isAbsolute(relVerificado)) {
    return null;
  }
  if (!caminhoCompleto.toLowerCase().endsWith('.md')) {
    return null;
  }

  return {
    pasta: pastaAbs,
    arquivoRelativo: relNormalizado.replace(/\\/g, '/'),
    caminhoCompleto,
  };
}

function descobrirWikilinksProjeto(pastaVault: string, manifesto: ProjetoManifesto): string[] {
  const links = new Set<string>();
  if (existsSync(join(pastaVault, 'Home.md'))) {
    links.add('[[Home]]');
  }
  const nomeCompacto = manifesto.projeto.nome.replace(/\s+/g, '');
  const candidatos = [
    `${manifesto.projeto.nome}.md`,
    `${nomeCompacto}.md`,
    `10-Projetos/${manifesto.projeto.nome}.md`,
    `10-Projetos/${nomeCompacto}.md`,
  ];
  for (const rel of candidatos) {
    const full = join(pastaVault, rel);
    if (existsSync(full)) {
      try {
        if (statSync(full).isFile()) {
          const base = rel.split('/').pop()!.replace(/\.md$/i, '');
          links.add(`[[${base}]]`);
        }
      } catch {
      }
    }
  }
  for (const extra of manifesto.fontesExternas?.linksObsidian ?? []) {
    const limpo = extra.replace(/^\[+|\]+$/g, '').trim();
    if (limpo) {
      links.add(`[[${limpo}]]`);
    }
  }
  return Array.from(links);
}

function gerarMarkdownEstadoObsidian(
  estado: EstadoProjetoCompleto,
  destino: DestinoObsidianResolvido,
  gatilho: string,
): string {
  const agora = new Date().toISOString();
  const agoraBr = formatarDataHoraPtBr(agora);
  const slug = estado.manifesto.projeto.slug;
  const nome = sanitizarTexto(estado.manifesto.projeto.nome, 80);
  const versaoRegras = estado.registro.ultimaVersaoRegras || 'v1';
  const linksTopo = descobrirWikilinksProjeto(destino.pasta, estado.manifesto);

  const nosAtivos = estado.registro.nos.filter(n => n.estado === 'RUNNING').length;
  const ordensAtivas = estado.ordens.filter((o: Ordem) => STATUS_ATIVOS_ORDEM.has(o.status));
  const aprovacoesPendentes = estado.aprovacoes.filter(a => a.status === 'pendente');

  const linhas: string[] = [
    '---',
    `titulo: Estado Vivo — ${nome}`,
    'tipo: estado-vivo',
    `projeto: ${slug}`,
    `versao_regras: ${versaoRegras}`,
    `atualizado_em: ${agora}`,
    `gatilho: ${sanitizarCelulaTabela(gatilho, 60)}`,
    `tags: [vitral, estado-vivo, ${slug}]`,
    '---',
    '',
    `# Estado Vivo — ${nome} (\`${slug}\`)`,
    '',
    linksTopo.length > 0 ? `- **Rede:** ${linksTopo.join(' · ')}` : '- **Rede:** Vitral 2.0',
    `- **Atualizado em:** ${agoraBr} (\`${sanitizarCelulaTabela(gatilho, 48)}\`)`,
    `- **Regra vigente:** \`${versaoRegras}\` | **Nós:** ${nosAtivos}/${estado.registro.nos.length} ativos | **Ordens ativas:** ${ordensAtivas.length}/${estado.ordens.length} | **APRs pendentes:** ${aprovacoesPendentes.length}`,
    '',
    '## Equipe e Nós Registrados',
    '',
    '| Nó | Tipo | Estado | Modelo | Ordem | Sync |',
    '|---|---|---|---|---|---|',
  ];

  if (estado.registro.nos.length === 0) {
    linhas.push('| - | - | - | - | - | - |');
  } else {
    for (const no of estado.registro.nos.slice(0, 40)) {
      linhas.push(
        `| ${sanitizarCelulaTabela(no.nome, 48)} | ${no.tipo} | \`${no.estado}\` | ${sanitizarCelulaTabela(no.modelo, 32)} | ${sanitizarCelulaTabela(no.ordemAtual || '-', 24)} | \`${sanitizarCelulaTabela(no.syncRegras, 16)}\` |`,
      );
    }
  }

  linhas.push('', '## Ordens Ativas (`ORD`)', '');
  if (ordensAtivas.length === 0) {
    linhas.push('_Nenhuma ordem ativa no momento._');
  } else {
    linhas.push('| ID | Título | Time | Status | Complexidade | Branch / PR |');
    linhas.push('|---|---|---|---|---|---|');
    for (const o of ordensAtivas.slice(0, 30)) {
      const refPr = o.pr && o.pr !== '-' ? `${o.branch} (${o.pr})` : o.branch;
      linhas.push(
        `| \`${o.id}\` | ${sanitizarCelulaTabela(o.titulo, 72)} | ${sanitizarCelulaTabela(o.timeId, 24)} | \`${o.status}\` | \`${o.complexidade}\` | ${sanitizarCelulaTabela(refPr, 48)} |`,
      );
    }
  }

  linhas.push('', '## Fila de Aprovações (`APR`)', '');
  if (aprovacoesPendentes.length === 0) {
    linhas.push('_Nenhuma aprovação pendente._');
  } else {
    for (const a of aprovacoesPendentes.slice(0, 20)) {
      linhas.push(
        `- **${a.id}** [\`${a.tipo}\`] (${sanitizarCelulaTabela(a.timeId, 24)}): ${sanitizarCelulaTabela(a.titulo, 120)}`,
      );
    }
  }

  linhas.push('', '## Últimas Mensagens do Mural', '');
  if (estado.mural.length === 0) {
    linhas.push('_Sem mensagens recentes no mural._');
  } else {
    for (const m of estado.mural.slice(0, 6)) {
      linhas.push(
        `- **${m.id}** [${m.tipo}] ${sanitizarCelulaTabela(m.de, 24)} -> ${sanitizarCelulaTabela(m.para, 24)}: ${sanitizarCelulaTabela(m.assunto, 120)}`,
      );
    }
  }

  linhas.push('', '## Regras Versionadas Recentes', '');
  if (estado.changelog.length === 0) {
    linhas.push('_Sem histórico de changelog._');
  } else {
    for (const r of estado.changelog.slice(0, 5)) {
      linhas.push(`- **${r.versao}** (${r.data}): ${sanitizarCelulaTabela(r.resumo, 140)}`);
    }
  }

  linhas.push('');
  return linhas.join('\n');
}

export function sincronizarNotaVivaObsidian(
  slug: string,
  gatilho = 'auto',
  estadoFornecido?: EstadoProjetoCompleto,
): ResultadoSyncObsidian {
  const estado = estadoFornecido ?? carregarEstadoProjeto(slug);
  const destino = resolverDestinoObsidian(estado.manifesto);
  if (!destino) {
    return {
      sincronizado: false,
      slug,
      motivo: 'Sem pastaObsidian configurada ou destino inválido',
    };
  }
  const markdown = gerarMarkdownEstadoObsidian(estado, destino, gatilho);
  garantirPasta(dirname(destino.caminhoCompleto));
  gravarTexto(destino.caminhoCompleto, markdown);
  return {
    sincronizado: true,
    slug,
    caminho: destino.caminhoCompleto,
  };
}

export function sincronizarObsidianSilencioso(
  slug: string,
  gatilho = 'auto',
  estadoFornecido?: EstadoProjetoCompleto,
): void {
  try {
    sincronizarNotaVivaObsidian(slug, gatilho, estadoFornecido);
  } catch {
  }
}
