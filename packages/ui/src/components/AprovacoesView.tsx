import { useEffect, useState } from 'react';
import { responderAprovacaoApi } from '../api';
import type { Aprovacao } from '../types';

interface Props {
  slugProjeto: string;
  aprovacoes: Aprovacao[];
  aoNotificar: (msg: string) => void;
  aoAtualizar: () => void;
}

export function AprovacoesView({ slugProjeto, aprovacoes, aoNotificar, aoAtualizar }: Props) {
  const [aba, setAba] = useState<'pendentes' | 'historico'>('pendentes');
  const [selectedId, setSelectedId] = useState<string>('');
  const [nota, setNota] = useState<string>('');
  const [enviando, setEnviando] = useState<boolean>(false);
  const [confirmacaoAtalho, setConfirmacaoAtalho] = useState<{
    aprId: string;
    decisao: 'aprovada' | 'rejeitada';
  } | null>(null);

  const pendentes = aprovacoes.filter(a => a.status === 'pendente');
  const historico = aprovacoes.filter(a => a.status !== 'pendente');
  const lista = aba === 'pendentes' ? pendentes : historico;
  const selecionada = lista.find(a => a.id === selectedId) ?? lista[0] ?? null;

  async function decidir(aprId: string, decisao: 'aprovada' | 'rejeitada' | 'ajustar', textoNota: string) {
    setEnviando(true);
    try {
      await responderAprovacaoApi(slugProjeto, aprId, decisao, textoNota);
      setNota('');
      setConfirmacaoAtalho(null);
      aoNotificar(`${aprId} marcada como "${decisao}"`);
      aoAtualizar();
    } catch (e) {
      aoNotificar(`Erro ao responder APR: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setEnviando(false);
    }
  }

  useEffect(() => {
    setConfirmacaoAtalho(null);
  }, [aba, selecionada?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!selecionada || lista.length === 0) return;
      if (confirmacaoAtalho) {
        if (e.key === 'Enter') {
          e.preventDefault();
          decidir(
            confirmacaoAtalho.aprId,
            confirmacaoAtalho.decisao,
            nota || (confirmacaoAtalho.decisao === 'aprovada' ? 'Aprovado via atalho' : 'Rejeitado via atalho'),
          );
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          setConfirmacaoAtalho(null);
          return;
        }
      }
      const idx = lista.findIndex(a => a.id === selecionada.id);
      const k = e.key.toLowerCase();
      if (k === 'j') {
        setSelectedId(lista[(Math.max(0, idx) + 1) % lista.length].id);
      } else if (k === 'k') {
        setSelectedId(lista[(Math.max(0, idx) - 1 + lista.length) % lista.length].id);
      } else if (k === 'a' && selecionada.status === 'pendente') {
        setConfirmacaoAtalho({ aprId: selecionada.id, decisao: 'aprovada' });
      } else if (k === 'r' && selecionada.status === 'pendente') {
        setConfirmacaoAtalho({ aprId: selecionada.id, decisao: 'rejeitada' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section className="space-y-4">
      {confirmacaoAtalho && (
        <div
          role="alert"
          className="v-fade-slide p-3 rounded-lg border border-v-accent bg-v-elev flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="text-v-ivory">
            Confirmar ação via teclado em <strong className="font-mono-vitral text-v-accent">{confirmacaoAtalho.aprId}</strong>:{' '}
            <strong className={confirmacaoAtalho.decisao === 'aprovada' ? 'text-v-ok' : 'text-v-err'}>
              {confirmacaoAtalho.decisao === 'aprovada' ? 'APROVAR' : 'REJEITAR'}
            </strong>
            ?
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={enviando}
              onClick={() =>
                decidir(
                  confirmacaoAtalho.aprId,
                  confirmacaoAtalho.decisao,
                  nota || (confirmacaoAtalho.decisao === 'aprovada' ? 'Aprovado via atalho' : 'Rejeitado via atalho'),
                )
              }
              className="vitral-focus px-3 py-1 rounded border border-v-accent bg-v-crimson text-v-ivory font-medium"
            >
              Confirmar [Enter]
            </button>
            <button
              type="button"
              onClick={() => setConfirmacaoAtalho(null)}
              className="vitral-focus px-3 py-1 rounded border border-v-border bg-v-card text-v-muted"
            >
              Cancelar [Esc]
            </button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-v-surface border border-v-subtle rounded-lg p-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAba('pendentes')}
            className={`vitral-focus px-3 py-1.5 rounded text-xs border ${
              aba === 'pendentes'
                ? 'border-v-crimson bg-v-blood/70 text-v-ivory'
                : 'border-v-border bg-v-card text-v-muted'
            }`}
          >
            Pendentes ({pendentes.length})
          </button>
          <button
            type="button"
            onClick={() => setAba('historico')}
            className={`vitral-focus px-3 py-1.5 rounded text-xs border ${
              aba === 'historico'
                ? 'border-v-accent-dim bg-v-elev text-v-accent'
                : 'border-v-border bg-v-card text-v-muted'
            }`}
          >
            Histórico ({historico.length})
          </button>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-v-dim">
          <span>Atalhos:</span>
          <kbd className="font-mono-vitral px-1.5 rounded bg-v-card border border-v-border">J</kbd>/
          <kbd className="font-mono-vitral px-1.5 rounded bg-v-card border border-v-border">K</kbd> navegar
          <kbd className="font-mono-vitral px-1.5 rounded bg-v-card border border-v-border">A</kbd> aprovar
          <kbd className="font-mono-vitral px-1.5 rounded bg-v-card border border-v-border">R</kbd> rejeitar
        </div>
      </div>

      {lista.length === 0 ? (
        <div className="bg-v-card border border-v-subtle rounded-lg p-8 text-center">
          <div className="font-serif-vitral text-base text-v-ok">Fila de Aprovações Limpa</div>
          <p className="text-xs text-v-muted mt-1">Nenhuma decisão humana nesta aba no momento.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 space-y-2">
            {lista.map(apr => {
              const sel = selecionada?.id === apr.id;
              return (
                <button
                  key={apr.id}
                  type="button"
                  onClick={() => setSelectedId(apr.id)}
                  className={`vitral-focus w-full text-left p-3.5 rounded-lg border transition-colors ${
                    sel ? 'border-v-accent bg-v-elev' : 'border-v-subtle bg-v-card hover:border-v-accent-dim/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-vitral text-xs text-v-accent">{apr.id}</span>
                      <span className="font-mono-vitral text-xs px-1.5 rounded bg-v-blood/70 border border-v-crimson text-v-ivory">
                        {apr.tipo}
                      </span>
                    </div>
                    <span className="font-mono-vitral text-xs text-v-dim">{apr.criadaEm.slice(0, 10)}</span>
                  </div>
                  <div className="text-xs font-medium text-v-ivory mt-1.5">{apr.titulo}</div>
                  <div className="font-mono-vitral text-xs text-v-dim mt-1">
                    {apr.ordemId ?? '-'} · {apr.timeId}
                  </div>
                </button>
              );
            })}
          </div>

          {selecionada && (
            <article className="lg:col-span-7 bg-v-card border border-v-accent-dim/70 rounded-lg p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-v-subtle">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-vitral text-xs px-2 py-0.5 rounded bg-v-elev border border-v-accent-dim text-v-accent">
                      {selecionada.id}
                    </span>
                    <span className="font-mono-vitral text-xs px-2 py-0.5 rounded bg-v-blood/70 border border-v-crimson text-v-ivory">
                      {selecionada.tipo}
                    </span>
                  </div>
                  <span className="font-mono-vitral text-xs text-v-muted">
                    {selecionada.ordemId ?? '-'} · {selecionada.timeId}
                  </span>
                </div>

                <h3 className="font-serif-vitral text-lg text-v-ivory">{selecionada.titulo}</h3>
                <p className="text-xs text-v-muted leading-relaxed">
                  {selecionada.detalhes || 'Sem detalhes adicionais registrados.'}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-md bg-v-surface border-l-2 border-v-accent">
                    <div className="text-xs text-v-accent font-medium mb-1">Recomendação</div>
                    <p className="text-xs text-v-ivory">{selecionada.recomendacao || 'Avaliar contexto antes de aprovar.'}</p>
                  </div>
                  <div className="p-3 rounded-md bg-v-surface border border-v-subtle">
                    <div className="text-xs text-v-dim font-medium mb-1">Impacto</div>
                    <p className="text-xs text-v-muted">{selecionada.impacto || 'Escopo isolado na ordem vinculada.'}</p>
                  </div>
                </div>
              </div>

              {selecionada.status === 'pendente' ? (
                <div className="pt-4 border-t border-v-subtle space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {['Aprovado sem ressalvas', 'Aprovar após testes verdes', 'Requer ajuste de escopo'].map(chip => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setNota(chip)}
                        className="vitral-focus px-2.5 py-1 rounded-full border border-v-border bg-v-surface hover:border-v-accent-dim text-xs text-v-muted"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={nota}
                    onChange={e => setNota(e.target.value)}
                    placeholder="Nota opcional do decisor..."
                    className="vitral-focus w-full bg-v-surface border border-v-border rounded px-3 py-2 text-xs text-v-ivory"
                  />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() => decidir(selecionada.id, 'rejeitada', nota)}
                      className="vitral-focus px-3.5 py-1.5 rounded border border-v-crimson bg-v-blood/60 hover:bg-v-crimson text-xs text-v-ivory"
                    >
                      Rejeitar
                    </button>
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() => decidir(selecionada.id, 'ajustar', nota)}
                      className="vitral-focus px-3.5 py-1.5 rounded border border-v-accent-dim bg-v-elev hover:bg-v-elev text-xs text-v-accent"
                    >
                      Pedir ajuste
                    </button>
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() => decidir(selecionada.id, 'aprovada', nota)}
                      className="vitral-focus px-4 py-1.5 rounded border border-v-ok/60 bg-v-ok/15 hover:bg-v-ok/25 text-xs font-medium text-v-ok"
                    >
                      Aprovar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-4 border-t border-v-subtle flex items-center justify-between text-xs">
                  <span
                    className={`font-mono-vitral uppercase ${
                      selecionada.status === 'aprovada'
                        ? 'text-v-ok'
                        : selecionada.status === 'rejeitada'
                          ? 'text-v-err'
                          : 'text-v-accent'
                    }`}
                  >
                    Decisão: {selecionada.status}
                  </span>
                  <span className="text-v-muted">{selecionada.decisaoUsuario || 'Sem nota adicional'}</span>
                </div>
              )}
            </article>
          )}
        </div>
      )}
    </section>
  );
}
