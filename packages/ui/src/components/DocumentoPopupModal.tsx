import { useEffect, useState } from 'react';
import { buscarConteudoDocumentoApi, resolverCaminhoApi } from '../api';
import type { FavoritoProjeto } from '../types';
import { MarkdownViewer } from './MarkdownViewer';

interface Props {
  slugProjeto: string;
  favorito: FavoritoProjeto | null;
  aoFechar: () => void;
  aoAbrirNaBiblioteca: (docId: string) => void;
}

function extrairExtensao(caminho: string): string {
  const idx = caminho.lastIndexOf('.');
  return idx >= 0 ? caminho.slice(idx).toLowerCase() : '.md';
}

export function DocumentoPopupModal({
  slugProjeto,
  favorito,
  aoFechar,
  aoAbrirNaBiblioteca,
}: Props) {
  const [conteudoTexto, setConteudoTexto] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const origemIdx = favorito
    ? (favorito.origemIdx ?? Number.parseInt(favorito.alvo.split(':')[0] || '0', 10)) || 0
    : 0;
  const caminhoRelativo = favorito
    ? favorito.subtitulo || favorito.alvo.replace(/^\d+:/, '')
    : '';
  const ext = extrairExtensao(caminhoRelativo);
  const ehImagem =
    ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp' || ext === '.svg';
  const ehHtml = ext === '.html';
  const ehTexto = !ehImagem && !ehHtml;

  useEffect(() => {
    if (!favorito) return;
    setZoom(1);
    setErro(null);
    if (!ehTexto) {
      setConteudoTexto('');
      setCarregando(false);
      return;
    }

    let ativo = true;
    setCarregando(true);
    buscarConteudoDocumentoApi(slugProjeto, origemIdx, caminhoRelativo)
      .then(res => {
        if (!ativo) return;
        if (res.tipo === 'json') {
          try {
            setConteudoTexto(JSON.stringify(JSON.parse(res.conteudo), null, 2));
          } catch {
            setConteudoTexto(res.conteudo);
          }
        } else {
          setConteudoTexto(res.conteudo);
        }
      })
      .catch(err => {
        if (ativo) setErro(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [slugProjeto, favorito, origemIdx, caminhoRelativo, ehTexto]);

  if (!favorito) return null;

  const urlDocumento = resolverCaminhoApi(
    `api/documento?projeto=${encodeURIComponent(slugProjeto)}&origem=${origemIdx}&arquivo=${encodeURIComponent(caminhoRelativo)}`,
  );

  return (
    <div
      onClick={aoFechar}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-[2px] p-3 sm:p-6"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="v-fade-slide w-full max-w-5xl h-[85vh] rounded-xl border border-[#8a642c] bg-[#110d0e] shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#1c1616] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[#e2ba5d] text-sm">★</span>
              <h2 className="font-serif-vitral text-base text-[#e2ba5d] truncate">{favorito.titulo}</h2>
              <span className="font-mono-vitral text-[11px] px-1.5 py-0.5 rounded bg-[#080607] border border-[#463a35] text-[#bfb3a4] shrink-0">
                {ext}
              </span>
            </div>
            <div className="font-mono-vitral text-[11px] text-[#9e9183] truncate mt-0.5">
              {caminhoRelativo}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
            {ehImagem && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom(0.75)}
                  className="vitral-focus px-2 py-1 rounded border border-[#463a35] text-[#bfb3a4] hover:text-[#f2e7ce]"
                >
                  75%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="vitral-focus px-2 py-1 rounded border border-[#463a35] text-[#bfb3a4] hover:text-[#f2e7ce]"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1.4)}
                  className="vitral-focus px-2 py-1 rounded border border-[#463a35] text-[#bfb3a4] hover:text-[#f2e7ce]"
                >
                  140%
                </button>
              </>
            )}

            {ehHtml && (
              <a
                href={urlDocumento}
                target="_blank"
                rel="noreferrer"
                className="vitral-focus px-2.5 py-1 rounded border border-[#8a642c] bg-[#29211f] text-[#e2ba5d]"
              >
                Abrir em nova aba
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                aoFechar();
                aoAbrirNaBiblioteca(favorito.alvo);
              }}
              className="vitral-focus px-3 py-1 rounded border border-[#463a35] hover:border-[#8a642c] bg-[#110d0e] text-[#bfb3a4] hover:text-[#f2e7ce]"
            >
              Abrir na Biblioteca →
            </button>

            <button
              type="button"
              onClick={aoFechar}
              className="vitral-focus px-3 py-1 rounded border border-[#8a642c] bg-[#961b26] hover:bg-[#b12330] text-[#f2e7ce] font-medium"
            >
              Fechar
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto vitral-scroll p-4 bg-[#080607]">
          {erro ? (
            <div className="p-4 rounded border border-[#961b26] bg-[#470b12]/60 text-xs text-[#f08a96]">
              Não foi possível abrir o documento: {erro}
            </div>
          ) : ehHtml ? (
            <iframe
              sandbox="allow-scripts"
              src={urlDocumento}
              title={favorito.titulo}
              className="w-full h-full rounded border border-[#463a35] bg-white"
            />
          ) : ehImagem ? (
            <div className="w-full h-full flex items-center justify-center overflow-auto">
              <img
                src={urlDocumento}
                alt={favorito.titulo}
                style={{ transform: `scale(${zoom})`, transition: 'transform 0.15s ease' }}
                className="max-w-full max-h-full object-contain"
              />
            </div>
          ) : carregando ? (
            <div className="text-xs text-[#9e9183] p-4">Carregando documento...</div>
          ) : ext === '.json' ? (
            <pre className="font-mono-vitral text-xs text-[#f2e7ce] bg-[#110d0e] border border-[#463a35] rounded p-4 overflow-x-auto vitral-scroll">
              {conteudoTexto}
            </pre>
          ) : (
            <div className="bg-[#110d0e] border border-white/[0.08] rounded-lg p-5 max-w-4xl mx-auto">
              <MarkdownViewer conteudo={conteudoTexto} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
