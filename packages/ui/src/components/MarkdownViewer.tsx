import type { ReactNode } from 'react';

interface Props {
  conteudo: string;
}

function renderInline(texto: string): ReactNode[] {
  const partes: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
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
        <strong key={`b-${idx++}`} className="font-semibold text-[#f2e7ce]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      partes.push(
        <code
          key={`c-${idx++}`}
          className="font-mono-vitral text-[11px] px-1.5 py-0.5 rounded bg-[#080607] border border-[#463a35] text-[#e2ba5d]"
        >
          {token.slice(1, -1)}
        </code>,
      );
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

export function MarkdownViewer({ conteudo }: Props) {
  if (!conteudo.trim()) {
    return <p className="text-xs text-[#9e9183]">Sem conteúdo disponível.</p>;
  }

  const linhas = conteudo.replace(/\r\n/g, '\n').split('\n');
  const blocos: ReactNode[] = [];
  let i = 0;
  let key = 0;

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
        <div key={`code-${key++}`} className="rounded-md border border-[#463a35] bg-[#080607] overflow-hidden">
          {lang && (
            <div className="px-3 py-1 border-b border-white/[0.06] bg-[#1c1616] font-mono-vitral text-[11px] text-[#9e9183]">
              {lang}
            </div>
          )}
          <pre className="p-3 overflow-x-auto vitral-scroll font-mono-vitral text-xs text-[#f2e7ce] leading-relaxed">
            {codigo.join('\n')}
          </pre>
        </div>,
      );
      continue;
    }

    if (/^---+$/.test(linha.trim())) {
      blocos.push(<hr key={`hr-${key++}`} className="border-white/[0.08]" />);
      i += 1;
      continue;
    }

    const matchHeading = /^(#{1,4})\s+(.+)$/.exec(linha);
    if (matchHeading) {
      const nivel = matchHeading[1].length;
      const titulo = matchHeading[2].trim();
      const cls =
        nivel === 1
          ? 'font-serif-vitral text-base text-[#e2ba5d] pt-1 pb-1 border-b border-[#8a642c]/40'
          : nivel === 2
            ? 'font-serif-vitral text-sm text-[#e2ba5d] pt-2'
            : 'text-xs font-semibold text-[#f2e7ce] uppercase tracking-wider pt-1';
      blocos.push(
        <div key={`h-${key++}`} className={cls}>
          {renderInline(titulo)}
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
        <div key={`tbl-${key++}`} className="overflow-x-auto vitral-scroll rounded-md border border-white/[0.08]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#1c1616] border-b border-white/[0.08] text-[#e2ba5d]">
                {cabecalho.map((c, idx) => (
                  <th key={idx} className="py-2 px-2.5 font-medium whitespace-nowrap">
                    {renderInline(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] bg-[#110d0e]">
              {corpo.map((row, rIdx) => (
                <tr key={rIdx}>
                  {cabecalho.map((_, cIdx) => (
                    <td key={cIdx} className="py-1.5 px-2.5 text-[#bfb3a4] align-top">
                      {renderInline(row[cIdx] ?? '')}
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
            <li key={idx} className="flex items-start gap-2 text-[13.5px] text-[#d6cab9] leading-relaxed">
              {it.check === 'x' ? (
                <span className="font-mono-vitral text-[#7be08a] shrink-0">[✓]</span>
              ) : it.check === ' ' ? (
                <span className="font-mono-vitral text-[#9e9183] shrink-0">[ ]</span>
              ) : (
                <span className="text-[#e2ba5d] shrink-0">•</span>
              )}
              <span className="min-w-0">{renderInline(it.texto)}</span>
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
      <p key={`p-${key++}`} className="text-[13.5px] text-[#d6cab9] leading-relaxed">
        {renderInline(paragrafo.join(' '))}
      </p>,
    );
  }

  return <div className="space-y-3">{blocos}</div>;
}
