import type { ReactNode } from 'react';

interface Props {
  conteudo: string;
  aoAbrirWikilink?: (alvo: string) => void;
}

interface FrontmatterExtraido {
  props: Array<{ chave: string; valor: string }>;
  tags: string[];
  corpo: string;
}

function extrairFrontmatterParaVisualizacao(raw: string): FrontmatterExtraido {
  const texto = raw.replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(texto);
  if (!m) return { props: [], tags: [], corpo: texto };

  const yaml = m[1];
  const corpo = texto.slice(m[0].length);
  const props: Array<{ chave: string; valor: string }> = [];
  const tags: string[] = [];
  let emListaTags = false;

  for (const ln of yaml.split('\n')) {
    const trim = ln.trim();
    if (!trim) continue;
    const mInlineTags = /^tags:\s*\[([^\]]*)\]/i.exec(trim);
    if (mInlineTags) {
      for (const it of mInlineTags[1].split(',')) {
        const t = it.trim().replace(/^['"#]+|['"]+$/g, '');
        if (t) tags.push(t);
      }
      emListaTags = false;
      continue;
    }
    if (/^tags:\s*$/i.test(trim)) {
      emListaTags = true;
      continue;
    }
    if (emListaTags) {
      const mItem = /^\s*-\s+(.+)$/.exec(ln);
      if (mItem) {
        const t = mItem[1].trim().replace(/^['"#]+|['"]+$/g, '');
        if (t) tags.push(t);
        continue;
      }
      emListaTags = false;
    }
    const mKv = /^([a-zA-Z0-9_-]+):\s*(.+)$/.exec(trim);
    if (mKv) {
      props.push({ chave: mKv[1], valor: mKv[2].trim().replace(/^['"]|['"]$/g, '') });
    }
  }

  return { props, tags, corpo };
}

function renderInline(texto: string, aoAbrirWikilink?: (alvo: string) => void): ReactNode[] {
  const partes: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[\[[^\]]+\]\])/g;
  let ultimo = 0;
  let idx = 0;
  for (const m of texto.matchAll(regex)) {
    const pos = m.index ?? 0;
    if (pos > ultimo) {
      partes.push(texto.slice(ultimo, pos));
    }
    const token = m[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      partes.push(
        <strong key={`b-${idx++}`} className="font-semibold text-v-ivory">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      partes.push(
        <code
          key={`c-${idx++}`}
          className="font-mono-vitral text-[11px] px-1.5 py-0.5 rounded bg-v-bg border border-v-border text-v-accent"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[[') && token.endsWith(']]')) {
      const interno = token.slice(2, -2);
      const [alvoRaw, rotuloRaw] = interno.split('|');
      const alvo = (alvoRaw ?? '').split('#')[0]?.trim() ?? '';
      const rotulo = (rotuloRaw ?? alvoRaw ?? interno).trim();
      if (aoAbrirWikilink && alvo) {
        partes.push(
          <button
            key={`wl-${idx++}`}
            type="button"
            title={`Abrir nota [[${alvo}]]`}
            onClick={() => aoAbrirWikilink(alvo)}
            className="vitral-focus inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded v-badge-temp font-mono-vitral text-[11px] hover:opacity-85 transition-opacity align-baseline"
          >
            <span>[[{rotulo}]]</span>
          </button>,
        );
      } else {
        partes.push(
          <span
            key={`wl-${idx++}`}
            className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded v-badge-temp font-mono-vitral text-[11px]"
          >
            [[{rotulo}]]
          </span>,
        );
      }
    }
    ultimo = pos + token.length;
  }
  if (ultimo < texto.length) {
    partes.push(texto.slice(ultimo));
  }
  return partes;
}

function dividirCelulasTabela(linha: string): string[] {
  return linha
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(c => c.trim());
}

function ehSeparadorTabela(linha: string): boolean {
  const limpa = linha.trim();
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(limpa);
}

export function MarkdownViewer({ conteudo, aoAbrirWikilink }: Props) {
  if (!conteudo.trim()) {
    return <p className="text-xs text-v-dim">Sem conteúdo disponível.</p>;
  }

  const fm = extrairFrontmatterParaVisualizacao(conteudo);
  const linhas = fm.corpo.split('\n');
  const blocos: ReactNode[] = [];
  let i = 0;
  let key = 0;

  if (fm.props.length > 0 || fm.tags.length > 0) {
    blocos.push(
      <div
        key="frontmatter"
        className="flex flex-wrap items-center gap-1.5 pb-2.5 border-b border-v-subtle text-[11px]"
      >
        {fm.props.map(p => (
          <span
            key={`fm-${p.chave}`}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-v-card border border-v-border font-mono-vitral"
          >
            <span className="text-v-dim">{p.chave}:</span>
            <span className="text-v-ivory">{p.valor}</span>
          </span>
        ))}
        {fm.tags.map(tag => (
          <span
            key={`tag-${tag}`}
            className="px-2 py-0.5 rounded-full v-badge-temp font-mono-vitral text-[10px]"
          >
            #{tag}
          </span>
        ))}
      </div>,
    );
  }

  while (i < linhas.length) {
    const linha = linhas[i];

    if (linha.trim().startsWith('```')) {
      const lang = linha.trim().slice(3).trim();
      const codigo: string[] = [];
      i += 1;
      while (i < linhas.length && !linhas[i].trim().startsWith('```')) {
        codigo.push(linhas[i]);
        i += 1;
      }
      i += 1;
      blocos.push(
        <div key={`code-${key++}`} className="rounded-md border border-v-border bg-v-bg overflow-hidden">
          {lang && (
            <div className="px-3 py-1 border-b border-v-subtle bg-v-card font-mono-vitral text-[11px] text-v-dim">
              {lang}
            </div>
          )}
          <pre className="p-3 overflow-x-auto vitral-scroll font-mono-vitral text-xs text-v-ivory leading-relaxed">
            {codigo.join('\n')}
          </pre>
        </div>,
      );
      continue;
    }

    if (/^---+$/.test(linha.trim())) {
      blocos.push(<hr key={`hr-${key++}`} className="border-v-subtle" />);
      i += 1;
      continue;
    }

    const matchHeading = /^(#{1,4})\s+(.+)$/.exec(linha);
    if (matchHeading) {
      const nivel = matchHeading[1].length;
      const titulo = matchHeading[2].trim();
      const cls =
        nivel === 1
          ? 'font-serif-vitral text-base text-v-accent pt-1 pb-1 border-b border-v-accent-dim/40'
          : nivel === 2
            ? 'font-serif-vitral text-sm text-v-accent pt-2'
            : 'text-xs font-semibold text-v-ivory uppercase tracking-wider pt-1';
      blocos.push(
        <div key={`h-${key++}`} className={cls}>
          {renderInline(titulo, aoAbrirWikilink)}
        </div>,
      );
      i += 1;
      continue;
    }

    if (
      linha.includes('|') &&
      i + 1 < linhas.length &&
      ehSeparadorTabela(linhas[i + 1])
    ) {
      const cabecalho = dividirCelulasTabela(linha);
      i += 2;
      const corpo: string[][] = [];
      while (i < linhas.length && linhas[i].includes('|') && linhas[i].trim()) {
        corpo.push(dividirCelulasTabela(linhas[i]));
        i += 1;
      }
      blocos.push(
        <div key={`tbl-${key++}`} className="overflow-x-auto vitral-scroll rounded-md border border-v-subtle">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-v-card border-b border-v-subtle text-v-accent">
                {cabecalho.map((c, idx) => (
                  <th key={idx} className="py-2 px-2.5 font-medium whitespace-nowrap">
                    {renderInline(c, aoAbrirWikilink)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] bg-v-surface">
              {corpo.map((row, rIdx) => (
                <tr key={rIdx}>
                  {cabecalho.map((_, cIdx) => (
                    <td key={cIdx} className="py-1.5 px-2.5 text-v-muted align-top">
                      {renderInline(row[cIdx] ?? '', aoAbrirWikilink)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^\s*([-*]|\d+\.)\s+/.test(linha)) {
      const itens: Array<{ texto: string; check: 'x' | ' ' | null }> = [];
      while (i < linhas.length && /^\s*([-*]|\d+\.)\s+/.test(linhas[i])) {
        const raw = linhas[i].replace(/^\s*([-*]|\d+\.)\s+/, '');
        if (raw.startsWith('[x] ') || raw.startsWith('[X] ')) {
          itens.push({ texto: raw.slice(4), check: 'x' });
        } else if (raw.startsWith('[ ] ')) {
          itens.push({ texto: raw.slice(4), check: ' ' });
        } else {
          itens.push({ texto: raw, check: null });
        }
        i += 1;
      }
      blocos.push(
        <ul key={`ul-${key++}`} className="space-y-1.5 pl-1">
          {itens.map((it, idx) => (
            <li key={idx} className="flex items-start gap-2 text-[13.5px] text-v-soft leading-relaxed">
              {it.check === 'x' ? (
                <span className="font-mono-vitral text-v-ok shrink-0">[✓]</span>
              ) : it.check === ' ' ? (
                <span className="font-mono-vitral text-v-dim shrink-0">[ ]</span>
              ) : (
                <span className="text-v-accent shrink-0">•</span>
              )}
              <span className="min-w-0">{renderInline(it.texto, aoAbrirWikilink)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    if (!linha.trim()) {
      i += 1;
      continue;
    }

    const paragrafo: string[] = [];
    while (
      i < linhas.length &&
      linhas[i].trim() &&
      !linhas[i].trim().startsWith('```') &&
      !/^(#{1,4})\s+/.test(linhas[i]) &&
      !/^\s*([-*]|\d+\.)\s+/.test(linhas[i]) &&
      !/^---+$/.test(linhas[i].trim()) &&
      !(linhas[i].includes('|') && i + 1 < linhas.length && ehSeparadorTabela(linhas[i + 1]))
    ) {
      paragrafo.push(linhas[i]);
      i += 1;
    }
    blocos.push(
      <p key={`p-${key++}`} className="text-[13.5px] text-v-soft leading-relaxed">
        {renderInline(paragrafo.join(' '), aoAbrirWikilink)}
      </p>,
    );
  }

  return <div className="space-y-3">{blocos}</div>;
}
