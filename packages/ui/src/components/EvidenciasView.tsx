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
      <div className="bg-[#110d0e] border border-white/[0.08] rounded-lg p-3.5">
        <div className="text-xs text-[#9e9183] uppercase tracking-wider mb-2.5">Saúde dos Ambientes</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {ambientes.map(env => (
            <div
              key={env.nome}
              className="bg-[#1c1616] border border-white/[0.08] rounded-md p-2.5 flex items-start gap-2.5"
            >
              <span
                className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                  env.status === 'saudavel' ? 'bg-[#7be08a]' : env.status === 'atencao' ? 'bg-[#e2ba5d]' : 'bg-[#9e9183]'
                }`}
              />
              <div className="min-w-0">
                <div className="font-mono-vitral text-xs text-[#f2e7ce]">{env.nome}</div>
                <div className="text-xs text-[#bfb3a4] mt-0.5">{env.detalhe}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {grupos.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 bg-[#110d0e] border border-white/[0.08] rounded-lg p-3">
          <button
            type="button"
            onClick={() => setGrupoSelecionado('todas')}
            className={`vitral-focus px-2.5 py-1 rounded text-xs border ${
              grupoSelecionado === 'todas'
                ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4] hover:text-[#f2e7ce]'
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
                  ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                  : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4] hover:text-[#f2e7ce]'
              }`}
            >
              {gr}
            </button>
          ))}
        </div>
      )}

      {evidenciasFiltradas.length === 0 ? (
        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-8 text-center">
          <div className="font-serif-vitral text-base text-[#e2ba5d]">Nenhuma Evidência Capturada Ainda</div>
          <p className="text-xs text-[#bfb3a4] mt-1">
            Salve capturas PNG, JPG, WEBP ou SVG em{' '}
            <code className="font-mono-vitral text-[#e2ba5d]">~/.vitral/projetos/{slugProjeto}/evidencias/</code> ou vincule uma pasta de evidências.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {evidenciasFiltradas.map(ev => (
            <article
              key={ev.id}
              className="bg-[#1c1616] border border-white/[0.08] hover:border-[#8a642c] rounded-lg overflow-hidden transition-colors flex flex-col justify-between"
            >
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setLightbox(ev);
                }}
                className="vitral-focus bg-[#080607] p-2 block w-full"
              >
                <img src={urlImg(ev.arquivo)} alt={ev.titulo} className="w-full h-44 object-contain" />
              </button>
              <div className="p-3.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-[#f2e7ce] truncate">{ev.titulo}</div>
                  <div className="font-mono-vitral text-[#9e9183]">{ev.arquivo}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setLightbox(ev);
                  }}
                  className="vitral-focus text-[#e2ba5d] hover:underline shrink-0"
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
          <div className="w-full max-w-4xl bg-[#110d0e] border border-[#8a642c] rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] bg-[#1c1616]">
              <div>
                <h3 className="font-serif-vitral text-sm text-[#e2ba5d]">{lightbox.titulo}</h3>
                <p className="font-mono-vitral text-xs text-[#9e9183]">{lightbox.arquivo}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="vitral-focus px-2.5 py-1 rounded border border-[#463a35] text-xs text-[#bfb3a4]"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1.25)}
                  className="vitral-focus px-2.5 py-1 rounded border border-[#463a35] text-xs text-[#bfb3a4]"
                >
                  125%
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="vitral-focus px-2.5 py-1 rounded border border-[#8a642c] bg-[#29211f] text-xs text-[#e2ba5d]"
                >
                  Fechar
                </button>
              </div>
            </div>
            <div className="p-4 bg-[#080607] flex items-center justify-center overflow-auto max-h-[75vh]">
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
