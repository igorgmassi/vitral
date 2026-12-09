import { useEffect, useState } from 'react';
import {
  alternarOrdemRevisadaApi,
  buscarDetalheOrdemApi,
  resolverCaminhoApi,
} from '../api';
import type { DetalheOrdem, EvidenciaItem, Ordem, PreferenciasOperador, VisaoAtiva } from '../types';
import { MarkdownViewer } from './MarkdownViewer';

interface Props {
  slugProjeto: string;
  ordens: Ordem[];
  preferencias?: PreferenciasOperador;
  aoNavegar: (visao: VisaoAtiva, extra?: { repoNome?: string }) => void;
  aoNotificar: (msg: string) => void;
  aoAtualizar: () => void;
}

export function RevisaoView({
  slugProjeto,
  ordens,
  preferencias,
  aoNavegar,
  aoNotificar,
  aoAtualizar,
}: Props) {
  const [filtro, setFiltro] = useState<'pendentes' | 'todas' | 'revisadas'>('pendentes');
  const [busca, setBusca] = useState('');
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<DetalheOrdem | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [salvandoRev, setSalvandoRev] = useState(false);
  const [zoomEv, setZoomEv] = useState<EvidenciaItem | null>(null);

  const mapaRevisadas = preferencias?.ordensRevisadas ?? {};

  const candidatas = ordens
    .filter(o => o.status === 'em_revisao' || o.status === 'concluida')
    .slice()
    .sort((a, b) => {
      const revA = Boolean(mapaRevisadas[a.id]);
      const revB = Boolean(mapaRevisadas[b.id]);
      if (revA !== revB) return revA ? 1 : -1;
      const emRevA = a.status === 'em_revisao' ? 1 : 0;
      const emRevB = b.status === 'em_revisao' ? 1 : 0;
      if (emRevA !== emRevB) return emRevB - emRevA;
      return b.atualizadaEm.localeCompare(a.atualizadaEm) || b.id.localeCompare(a.id);
    });

  const filtradas = candidatas.filter(o => {
    const rev = Boolean(mapaRevisadas[o.id]);
    if (filtro === 'pendentes' && rev) return false;
    if (filtro === 'revisadas' && !rev) return false;
    if (busca.trim()) {
      const q = busca.toLowerCase();
      return (
        o.id.toLowerCase().includes(q) ||
        o.titulo.toLowerCase().includes(q) ||
        (o.referenciaBoard ?? '').toLowerCase().includes(q) ||
        o.repositorios.join(',').toLowerCase().includes(q)
      );
    }
    return true;
  });

  useEffect(() => {
    if (filtradas.length === 0) {
      setSelecionadaId(null);
      return;
    }
    setSelecionadaId(prev =>
      prev && filtradas.some(o => o.id === prev) ? prev : filtradas[0].id,
    );
  }, [slugProjeto, filtro, busca, ordens.length]);

  const selecionada = filtradas.find(o => o.id === selecionadaId) ?? filtradas[0] ?? null;

  useEffect(() => {
    if (!selecionada) {
      setDetalhe(null);
      return;
    }
    let ativo = true;
    setCarregando(true);
    buscarDetalheOrdemApi(slugProjeto, selecionada.id)
      .then(res => {
        if (ativo) setDetalhe(res);
      })
      .catch(() => {
        if (ativo) setDetalhe(null);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [slugProjeto, selecionada?.id]);

  const urlImg = (arquivo: string) =>
    resolverCaminhoApi(`api/evidencia?projeto=${encodeURIComponent(slugProjeto)}&arquivo=${encodeURIComponent(arquivo)}`);

  async function alternarRevisao(ordemId: string, marcar: boolean) {
    if (salvandoRev) return;
    setSalvandoRev(true);
    try {
      await alternarOrdemRevisadaApi(slugProjeto, ordemId, marcar);
      aoNotificar(marcar ? `${ordemId} marcada como revisada ✓` : `Marca de revisão removida de ${ordemId}`);
      await Promise.resolve(aoAtualizar());
    } catch (err) {
      aoNotificar(`Erro ao atualizar revisão: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSalvandoRev(false);
    }
  }

  const pendentesCount = candidatas.filter(o => !mapaRevisadas[o.id]).length;
  const revisadasCount = candidatas.filter(o => Boolean(mapaRevisadas[o.id])).length;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-v-surface border border-v-subtle rounded-lg p-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFiltro('pendentes')}
            className={`vitral-focus px-3 py-1.5 rounded border ${
              filtro === 'pendentes'
                ? 'border-v-accent-dim bg-v-elev text-v-accent'
                : 'border-v-border bg-v-card text-v-muted'
            }`}
          >
            Pendentes ({pendentesCount})
          </button>
          <button
            type="button"
            onClick={() => setFiltro('revisadas')}
            className={`vitral-focus px-3 py-1.5 rounded border ${
              filtro === 'revisadas'
                ? 'border-v-accent-dim bg-v-elev text-v-ok'
                : 'border-v-border bg-v-card text-v-muted'
            }`}
          >
            Revisadas ({revisadasCount})
          </button>
          <button
            type="button"
            onClick={() => setFiltro('todas')}
            className={`vitral-focus px-3 py-1.5 rounded border ${
              filtro === 'todas'
                ? 'border-v-accent-dim bg-v-elev text-v-accent'
                : 'border-v-border bg-v-card text-v-muted'
            }`}
          >
            Todas ({candidatas.length})
          </button>
        </div>

        <input
          type="search"
          value={busca}
          onChange={e => setBusca(e.target.value)}
          placeholder="Buscar entrega pronta..."
          className="vitral-focus w-full sm:w-64 bg-v-card border border-v-border rounded px-3 py-1.5 text-xs text-v-ivory"
        />
      </div>

      {filtradas.length === 0 ? (
        <div className="bg-v-card border border-v-subtle rounded-lg p-8 text-center space-y-2">
          <div className="font-serif-vitral text-base text-v-ok">
            {filtro === 'pendentes' ? 'Tudo Revisado por Aqui ✓' : 'Nenhuma Entrega Nessa Fila'}
          </div>
          <p className="text-xs text-v-muted">
            Quando uma ordem entra em revisão ou é concluída pelos times, ela aparece aqui com especificação, capturas e atalho de diff.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <aside className="lg:col-span-4 bg-v-surface border border-v-subtle rounded-lg overflow-hidden flex flex-col max-h-[72vh]">
            <div className="px-3.5 py-2.5 border-b border-v-subtle bg-v-card flex items-center justify-between text-xs">
              <span className="font-serif-vitral text-v-accent">Fila de Revisão ({filtradas.length})</span>
              <span className="font-mono-vitral text-v-dim">em revisão / concluídas</span>
            </div>
            <div className="flex-1 overflow-y-auto vitral-scroll p-2 space-y-1.5">
              {filtradas.map(o => {
                const jaRev = Boolean(mapaRevisadas[o.id]);
                const sel = selecionada?.id === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setSelecionadaId(o.id)}
                    className={`vitral-focus v-card-lift w-full text-left p-3 rounded-md border space-y-1 ${
                      sel
                        ? 'border-v-accent bg-v-elev'
                        : jaRev
                          ? 'border-v-subtle bg-v-card/70 hover:border-v-accent-dim/60'
                          : 'border-v-accent-dim/50 bg-v-card hover:border-v-accent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono-vitral text-v-accent font-medium">{o.id}</span>
                        {o.referenciaBoard && (
                          <span className="font-mono-vitral text-[11px] px-1.5 rounded bg-v-bg border border-v-border text-v-muted">
                            {o.referenciaBoard}
                          </span>
                        )}
                      </div>
                      {jaRev ? (
                        <span className="font-mono-vitral text-[11px] text-v-ok">Revisado ✓</span>
                      ) : (
                        <span className="font-mono-vitral text-[11px] text-v-accent">
                          {o.status === 'em_revisao' ? 'Em revisão' : 'Concluída'}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-medium text-v-ivory line-clamp-2">{o.titulo}</div>
                    <div className="flex items-center justify-between text-[11px] font-mono-vitral text-v-dim">
                      <span className="truncate">{o.timeId} · {o.repositorios.join(', ') || '-'}</span>
                      <span className="shrink-0">{o.atualizadaEm.slice(0, 10)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {selecionada && (
            <div className="lg:col-span-8 bg-v-surface border border-v-subtle rounded-lg overflow-hidden flex flex-col max-h-[72vh]">
              <div className="px-4 py-3.5 border-b border-v-subtle bg-v-card flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono-vitral text-v-accent font-semibold">{selecionada.id}</span>
                    {selecionada.referenciaBoard && (
                      <span className="font-mono-vitral px-2 py-0.5 rounded bg-v-elev border border-v-border text-v-ivory">
                        {selecionada.referenciaBoard}
                      </span>
                    )}
                    <span className="font-mono-vitral text-v-dim">
                      {selecionada.timeId} · PR: {selecionada.pr || '-'}
                    </span>
                  </div>
                  <h3 className="font-serif-vitral text-base text-v-ivory mt-1">{selecionada.titulo}</h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selecionada.repositorios[0] && (
                    <button
                      type="button"
                      onClick={() => aoNavegar('git', { repoNome: selecionada.repositorios[0] })}
                      className="vitral-focus px-3 py-1.5 rounded border border-v-border hover:border-v-accent-dim bg-v-surface text-xs text-v-accent"
                    >
                      Abrir Git / Diff →
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={salvandoRev}
                    onClick={() => alternarRevisao(selecionada.id, !mapaRevisadas[selecionada.id])}
                    className={`vitral-focus px-3.5 py-1.5 rounded border text-xs font-medium disabled:opacity-50 ${
                      mapaRevisadas[selecionada.id]
                        ? 'border-v-ok/60 bg-v-ok/15 text-v-ok'
                        : 'border-v-accent-dim bg-v-crimson hover:bg-v-crimson text-v-ivory'
                    }`}
                  >
                    {mapaRevisadas[selecionada.id] ? 'Revisado por mim ✓' : 'Marcar como revisado ✓'}
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto vitral-scroll p-4 space-y-5">
                {detalhe && detalhe.evidenciasRelacionadas.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium uppercase tracking-wider text-v-accent">
                      Evidências Visuais Ligadas ({detalhe.evidenciasRelacionadas.length})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {detalhe.evidenciasRelacionadas.map(ev => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setZoomEv(ev)}
                          className="vitral-focus bg-v-card border border-v-subtle hover:border-v-accent-dim rounded-md overflow-hidden text-left"
                        >
                          <div className="bg-v-bg p-1.5">
                            <img src={urlImg(ev.arquivo)} alt={ev.titulo} className="w-full h-28 object-contain" />
                          </div>
                          <div className="px-2 py-1.5 text-[11px] text-v-ivory truncate">{ev.titulo}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-medium uppercase tracking-wider text-v-accent">
                    Especificação &amp; Resumo
                  </div>
                  {carregando ? (
                    <div className="text-xs text-v-dim">Carregando especificação da entrega...</div>
                  ) : detalhe?.conteudo ? (
                    <div className="bg-v-card/60 border border-v-subtle rounded-lg p-4">
                      <MarkdownViewer conteudo={detalhe.conteudo} />
                    </div>
                  ) : (
                    <div className="bg-v-card border border-v-border rounded p-3 text-xs text-v-ivory">
                      {selecionada.escopo || selecionada.notaStatus || 'Sem arquivo Markdown detalhado.'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {zoomEv && (
        <div
          onClick={() => setZoomEv(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-4xl bg-v-surface border border-v-accent-dim rounded-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-v-subtle bg-v-card">
              <div className="font-serif-vitral text-sm text-v-accent">{zoomEv.titulo}</div>
              <button
                type="button"
                onClick={() => setZoomEv(null)}
                className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev text-xs text-v-accent"
              >
                Fechar
              </button>
            </div>
            <div className="p-4 bg-v-bg flex items-center justify-center max-h-[75vh]">
              <img src={urlImg(zoomEv.arquivo)} alt={zoomEv.titulo} className="max-w-full max-h-[68vh] object-contain" />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
