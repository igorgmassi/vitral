import { useState } from 'react';
import { resolverCaminhoApi } from '../api';
import type { AmbienteLocalStatus, EvidenciaItem } from '../types';

interface Props {
  slugProjeto: string;
  ambientes: AmbienteLocalStatus[];
  evidencias: EvidenciaItem[];
}

export function EvidenciasView({ slugProjeto, ambientes, evidencias }: Props) {
  const [lightbox, setLightbox] = useState<EvidenciaItem | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [grupoSelecionado, setGrupoSelecionado] = useState<string>('todas');

  const grupos = Array.from(new Set(evidencias.map(e => e.grupo).filter((g): g is string => Boolean(g)))).sort();
  const evidenciasFiltradas =
    grupoSelecionado === 'todas' ? evidencias : evidencias.filter(e => e.grupo === grupoSelecionado);

  const urlImg = (arquivo: string) =>
    resolverCaminhoApi(`api/evidencia?projeto=${encodeURIComponent(slugProjeto)}&arquivo=${encodeURIComponent(arquivo)}`);

  return (
    <section className="space-y-4">
      <div className="bg-v-surface border border-v-subtle rounded-lg p-3.5">
        <div className="text-xs text-v-dim uppercase tracking-wider mb-2.5">Saúde dos Ambientes</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {ambientes.map(env => (
            <div
              key={env.nome}
              className="bg-v-card border border-v-subtle rounded-md p-2.5 flex items-start gap-2.5"
            >
              <span
                className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                  env.status === 'saudavel' ? 'bg-v-ok' : env.status === 'atencao' ? 'bg-v-accent' : 'bg-v-dim'
                }`}
              />
              <div className="min-w-0">
                <div className="font-mono-vitral text-xs text-v-ivory">{env.nome}</div>
                <div className="text-xs text-v-muted mt-0.5">{env.detalhe}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {grupos.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 bg-v-surface border border-v-subtle rounded-lg p-3">
          <button
            type="button"
            onClick={() => setGrupoSelecionado('todas')}
            className={`vitral-focus px-2.5 py-1 rounded text-xs border ${
              grupoSelecionado === 'todas'
                ? 'border-v-accent-dim bg-v-elev text-v-accent'
                : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
            }`}
          >
            Todas ({evidencias.length})
          </button>
          {grupos.map(gr => (
            <button
              key={gr}
              type="button"
              onClick={() => setGrupoSelecionado(gr)}
              className={`vitral-focus px-2.5 py-1 rounded text-xs border font-mono-vitral ${
                grupoSelecionado === gr
                  ? 'border-v-accent-dim bg-v-elev text-v-accent'
                  : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
              }`}
            >
              {gr}
            </button>
          ))}
        </div>
      )}

      {evidenciasFiltradas.length === 0 ? (
        <div className="bg-v-card border border-v-subtle rounded-lg p-8 text-center">
          <div className="font-serif-vitral text-base text-v-accent">Nenhuma Evidência Capturada Ainda</div>
          <p className="text-xs text-v-muted mt-1">
            Salve capturas PNG, JPG, WEBP ou SVG em{' '}
            <code className="font-mono-vitral text-v-accent">~/.vitral/projetos/{slugProjeto}/evidencias/</code> ou vincule uma pasta de evidências.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {evidenciasFiltradas.map(ev => (
            <article
              key={ev.id}
              className="bg-v-card border border-v-subtle hover:border-v-accent-dim rounded-lg overflow-hidden transition-colors flex flex-col justify-between"
            >
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setLightbox(ev);
                }}
                className="vitral-focus bg-v-bg p-2 block w-full"
              >
                <img src={urlImg(ev.arquivo)} alt={ev.titulo} className="w-full h-44 object-contain" />
              </button>
              <div className="p-3.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-v-ivory truncate">{ev.titulo}</div>
                  <div className="font-mono-vitral text-v-dim">{ev.arquivo}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setLightbox(ev);
                  }}
                  className="vitral-focus text-v-accent hover:underline shrink-0"
                >
                  Ampliar
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-4xl bg-v-surface border border-v-accent-dim rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-v-subtle bg-v-card">
              <div>
                <h3 className="font-serif-vitral text-sm text-v-accent">{lightbox.titulo}</h3>
                <p className="font-mono-vitral text-xs text-v-dim">{lightbox.arquivo}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="vitral-focus px-2.5 py-1 rounded border border-v-border text-xs text-v-muted"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1.25)}
                  className="vitral-focus px-2.5 py-1 rounded border border-v-border text-xs text-v-muted"
                >
                  125%
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev text-xs text-v-accent"
                >
                  Fechar
                </button>
              </div>
            </div>
            <div className="p-4 bg-v-bg flex items-center justify-center overflow-auto max-h-[75vh]">
              <img
                src={urlImg(lightbox.arquivo)}
                alt={lightbox.titulo}
                style={{ transform: `scale(${zoom})`, transition: 'transform 0.15s ease' }}
                className="max-w-full max-h-[68vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
