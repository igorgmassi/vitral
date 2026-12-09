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
      role="dialog"
      aria-modal="true"
      aria-label={favorito.titulo}
      onClick={aoFechar}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-[2px] p-3 sm:p-6"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="v-fade-slide w-full max-w-5xl h-[85vh] rounded-xl border border-v-accent-dim bg-v-surface shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="px-5 py-3.5 border-b border-v-subtle bg-v-card flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-v-accent text-sm">★</span>
              <h2 className="font-serif-vitral text-base text-v-accent truncate">{favorito.titulo}</h2>
              <span className="font-mono-vitral text-[11px] px-1.5 py-0.5 rounded bg-v-bg border border-v-border text-v-muted shrink-0">
                {ext}
              </span>
            </div>
            <div className="font-mono-vitral text-[11px] text-v-dim truncate mt-0.5">
              {caminhoRelativo}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
            {ehImagem && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom(0.75)}
                  className="vitral-focus px-2 py-1 rounded border border-v-border text-v-muted hover:text-v-ivory"
                >
                  75%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="vitral-focus px-2 py-1 rounded border border-v-border text-v-muted hover:text-v-ivory"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1.4)}
                  className="vitral-focus px-2 py-1 rounded border border-v-border text-v-muted hover:text-v-ivory"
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
                className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev text-v-accent"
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
              className="vitral-focus px-3 py-1 rounded border border-v-border hover:border-v-accent-dim bg-v-surface text-v-muted hover:text-v-ivory"
            >
              Abrir na Biblioteca →
            </button>

            <button
              type="button"
              onClick={aoFechar}
              className="vitral-focus px-3 py-1 rounded border border-v-accent-dim bg-v-crimson hover:bg-v-crimson text-v-ivory font-medium"
            >
              Fechar
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto vitral-scroll p-4 bg-v-bg">
          {erro ? (
            <div className="p-4 rounded border border-v-crimson bg-v-blood/60 text-xs text-v-err">
              Não foi possível abrir o documento: {erro}
            </div>
          ) : ehHtml ? (
            <iframe
              sandbox="allow-scripts"
              src={urlDocumento}
              title={favorito.titulo}
              className="w-full h-full rounded border border-v-border bg-white"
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
            <div className="space-y-3 p-4 max-w-2xl mx-auto" aria-label="Carregando documento">
              <div className="h-5 w-1/2 v-skeleton" />
              <div className="h-3.5 w-full v-skeleton" />
              <div className="h-3.5 w-11/12 v-skeleton" />
              <div className="h-3.5 w-4/5 v-skeleton" />
            </div>
          ) : ext === '.json' ? (
            <pre className="font-mono-vitral text-xs text-v-ivory bg-v-surface border border-v-border rounded p-4 overflow-x-auto vitral-scroll">
              {conteudoTexto}
            </pre>
          ) : (
            <div className="bg-v-surface border border-v-subtle rounded-lg p-5 max-w-4xl mx-auto">
              <MarkdownViewer conteudo={conteudoTexto} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
