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

  const pendentes = aprovacoes.filter(a => a.status === 'pendente');
  const historico = aprovacoes.filter(a => a.status !== 'pendente');
  const lista = aba === 'pendentes' ? pendentes : historico;
  const selecionada = lista.find(a => a.id === selectedId) ?? lista[0] ?? null;

  async function decidir(aprId: string, decisao: 'aprovada' | 'rejeitada' | 'ajustar', textoNota: string) {
    setEnviando(true);
    try {
      await responderAprovacaoApi(slugProjeto, aprId, decisao, textoNota);
      setNota('');
      aoNotificar(`${aprId} marcada como "${decisao}"`);
      aoAtualizar();
    } catch (e) {
      aoNotificar(`Erro ao responder APR: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setEnviando(false);
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!selecionada || lista.length === 0) return;
      const idx = lista.findIndex(a => a.id === selecionada.id);
      const k = e.key.toLowerCase();
      if (k === 'j') {
        setSelectedId(lista[(Math.max(0, idx) + 1) % lista.length].id);
      } else if (k === 'k') {
        setSelectedId(lista[(Math.max(0, idx) - 1 + lista.length) % lista.length].id);
      } else if (k === 'a' && selecionada.status === 'pendente') {
        decidir(selecionada.id, 'aprovada', nota || 'Aprovado via atalho');
      } else if (k === 'r' && selecionada.status === 'pendente') {
        decidir(selecionada.id, 'rejeitada', nota || 'Rejeitado via atalho');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#110d0e] border border-white/[0.08] rounded-lg p-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAba('pendentes')}
            className={`vitral-focus px-3 py-1.5 rounded text-xs border ${
              aba === 'pendentes'
                ? 'border-[#961b26] bg-[#470b12]/70 text-[#f2e7ce]'
                : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4]'
            }`}
          >
            Pendentes ({pendentes.length})
          </button>
          <button
            type="button"
            onClick={() => setAba('historico')}
            className={`vitral-focus px-3 py-1.5 rounded text-xs border ${
              aba === 'historico'
                ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4]'
            }`}
          >
            Histórico ({historico.length})
          </button>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-[#9e9183]">
          <span>Atalhos:</span>
          <kbd className="font-mono-vitral px-1.5 rounded bg-[#1c1616] border border-[#463a35]">J</kbd>/
          <kbd className="font-mono-vitral px-1.5 rounded bg-[#1c1616] border border-[#463a35]">K</kbd> navegar
          <kbd className="font-mono-vitral px-1.5 rounded bg-[#1c1616] border border-[#463a35]">A</kbd> aprovar
          <kbd className="font-mono-vitral px-1.5 rounded bg-[#1c1616] border border-[#463a35]">R</kbd> rejeitar
        </div>
      </div>

      {lista.length === 0 ? (
        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-8 text-center">
          <div className="font-serif-vitral text-base text-[#7be08a]">Fila de Aprovações Limpa</div>
          <p className="text-xs text-[#bfb3a4] mt-1">Nenhuma decisão humana nesta aba no momento.</p>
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
                    sel ? 'border-[#e2ba5d] bg-[#29211f]' : 'border-white/[0.08] bg-[#1c1616] hover:border-[#8a642c]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-vitral text-xs text-[#e2ba5d]">{apr.id}</span>
                      <span className="font-mono-vitral text-xs px-1.5 rounded bg-[#470b12]/70 border border-[#961b26] text-[#f2e7ce]">
                        {apr.tipo}
                      </span>
                    </div>
                    <span className="font-mono-vitral text-xs text-[#9e9183]">{apr.criadaEm.slice(0, 10)}</span>
                  </div>
                  <div className="text-xs font-medium text-[#f2e7ce] mt-1.5">{apr.titulo}</div>
                  <div className="font-mono-vitral text-xs text-[#9e9183] mt-1">
                    {apr.ordemId ?? '-'} · {apr.timeId}
                  </div>
                </button>
              );
            })}
          </div>

          {selecionada && (
            <article className="lg:col-span-7 bg-[#1c1616] border border-[#8a642c]/70 rounded-lg p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-vitral text-xs px-2 py-0.5 rounded bg-[#29211f] border border-[#8a642c] text-[#e2ba5d]">
                      {selecionada.id}
                    </span>
                    <span className="font-mono-vitral text-xs px-2 py-0.5 rounded bg-[#470b12]/70 border border-[#961b26] text-[#f2e7ce]">
                      {selecionada.tipo}
                    </span>
                  </div>
                  <span className="font-mono-vitral text-xs text-[#bfb3a4]">
                    {selecionada.ordemId ?? '-'} · {selecionada.timeId}
                  </span>
                </div>

                <h3 className="font-serif-vitral text-lg text-[#f2e7ce]">{selecionada.titulo}</h3>
                <p className="text-xs text-[#bfb3a4] leading-relaxed">
                  {selecionada.detalhes || 'Sem detalhes adicionais registrados.'}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-md bg-[#110d0e] border-l-2 border-[#e2ba5d]">
                    <div className="text-xs text-[#e2ba5d] font-medium mb-1">Recomendação</div>
                    <p className="text-xs text-[#f2e7ce]">{selecionada.recomendacao || 'Avaliar contexto antes de aprovar.'}</p>
                  </div>
                  <div className="p-3 rounded-md bg-[#110d0e] border border-white/[0.08]">
                    <div className="text-xs text-[#9e9183] font-medium mb-1">Impacto</div>
                    <p className="text-xs text-[#bfb3a4]">{selecionada.impacto || 'Escopo isolado na ordem vinculada.'}</p>
                  </div>
                </div>
              </div>

              {selecionada.status === 'pendente' ? (
                <div className="pt-4 border-t border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {['Aprovado sem ressalvas', 'Aprovar após testes verdes', 'Requer ajuste de escopo'].map(chip => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setNota(chip)}
                        className="vitral-focus px-2.5 py-1 rounded-full border border-[#463a35] bg-[#110d0e] hover:border-[#8a642c] text-xs text-[#bfb3a4]"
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
                    className="vitral-focus w-full bg-[#110d0e] border border-[#463a35] rounded px-3 py-2 text-xs text-[#f2e7ce]"
                  />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() => decidir(selecionada.id, 'rejeitada', nota)}
                      className="vitral-focus px-3.5 py-1.5 rounded border border-[#961b26] bg-[#470b12]/60 hover:bg-[#961b26] text-xs text-[#f2e7ce]"
                    >
                      Rejeitar
                    </button>
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() => decidir(selecionada.id, 'ajustar', nota)}
                      className="vitral-focus px-3.5 py-1.5 rounded border border-[#8a642c] bg-[#29211f] hover:bg-[#3a2f2b] text-xs text-[#e2ba5d]"
                    >
                      Pedir ajuste
                    </button>
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() => decidir(selecionada.id, 'aprovada', nota)}
                      className="vitral-focus px-4 py-1.5 rounded border border-[#7be08a]/60 bg-[#7be08a]/15 hover:bg-[#7be08a]/25 text-xs font-medium text-[#7be08a]"
                    >
                      Aprovar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between text-xs">
                  <span
                    className={`font-mono-vitral uppercase ${
                      selecionada.status === 'aprovada'
                        ? 'text-[#7be08a]'
                        : selecionada.status === 'rejeitada'
                          ? 'text-[#f08a96]'
                          : 'text-[#e2ba5d]'
                    }`}
                  >
                    Decisão: {selecionada.status}
                  </span>
                  <span className="text-[#bfb3a4]">{selecionada.decisaoUsuario || 'Sem nota adicional'}</span>
                </div>
              )}
            </article>
          )}
        </div>
      )}
    </section>
  );
}
