import { useEffect, useRef, useState } from 'react';
import { formatarTokensCurtos } from '../notificacoes';
import type { EstadoProjetoCompleto, VisaoAtiva } from '../types';

interface Props {
  estado: EstadoProjetoCompleto | null;
  expandirNoHover?: boolean;
  aoNavegar: (visao: VisaoAtiva) => void;
}

export function DockOperacao({ estado, expandirNoHover = true, aoNavegar }: Props) {
  const [aberto, setAberto] = useState(false);
  const [fixadoAberto, setFixadoAberto] = useState(false);
  const [aba, setAba] = useState<'pulso' | 'tokens' | 'revisao' | 'resumo'>('pulso');
  const enterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (enterTimerRef.current) clearTimeout(enterTimerRef.current);
      if (leaveTimerRef.current) clearTimeout(leaveTimerRef.current);
    };
  }, []);

  if (!estado) return null;

  function cancelarTimers() {
    if (enterTimerRef.current) {
      clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  }

  function aoEntrarMouse() {
    cancelarTimers();
    if (!expandirNoHover || aberto) return;
    enterTimerRef.current = setTimeout(() => {
      setAberto(true);
    }, 130);
  }

  function aoSairMouse() {
    cancelarTimers();
    if (!expandirNoHover || fixadoAberto) return;
    leaveTimerRef.current = setTimeout(() => {
      setAberto(false);
    }, 240);
  }

  function fecharDock() {
    cancelarTimers();
    setFixadoAberto(false);
    setAberto(false);
  }

  const nos = estado.registro.nos;
  const ativos = nos.filter(n => n.estado === 'RUNNING');
  const revisadas = estado.preferencias?.ordensRevisadas ?? {};
  const pendentesRevisao = estado.ordens.filter(
    o => (o.status === 'em_revisao' || o.status === 'concluida') && !revisadas[o.id],
  );

  let entradaHoje = 0;
  let saidaHoje = 0;
  let cacheTotal = 0;
  let entradaTotal = 0;
  for (const n of nos) {
    if (!n.tokens) continue;
    entradaHoje += n.tokens.entradaHoje;
    saidaHoje += n.tokens.saidaHoje;
    cacheTotal += n.tokens.cacheLeituraTotal;
    entradaTotal += n.tokens.entradaTotal;
  }
  const cachePctGeral =
    entradaTotal + cacheTotal > 0 ? Math.round((cacheTotal / (entradaTotal + cacheTotal)) * 100) : 0;

  return (
    <footer
      onMouseEnter={aoEntrarMouse}
      onMouseLeave={aoSairMouse}
      className="relative shrink-0 z-30 border-t border-[#8a642c]/60 bg-[#110d0e]/95 backdrop-blur shadow-2xl"
    >
      {aberto && (
        <div className="v-dock-up absolute bottom-full left-0 right-0 z-40 border-t border-b border-[#8a642c]/70 bg-[#110d0e]/98 backdrop-blur-md shadow-2xl max-h-[45vh] flex flex-col">
          <div className="max-w-[1600px] w-full mx-auto px-4 py-2 bg-[#1c1616] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['pulso', `Pulso (${ativos.length} ativos)`],
                  ['tokens', 'Tokens & Esforço'],
                  ['revisao', `Revisão Rápida (${pendentesRevisao.length})`],
                  ['resumo', 'Resumo & Métricas'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAba(id)}
                  className={`vitral-focus px-3 py-1 rounded border transition-colors ${
                    aba === id
                      ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                      : 'border-[#463a35] bg-[#110d0e] text-[#bfb3a4] hover:text-[#f2e7ce]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFixadoAberto(v => !v)}
                className={`vitral-focus px-2.5 py-1 rounded border text-xs ${
                  fixadoAberto
                    ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                    : 'border-[#463a35] bg-[#110d0e] text-[#9e9183] hover:text-[#f2e7ce]'
                }`}
              >
                {fixadoAberto ? 'Fixado' : 'Fixar'}
              </button>
              <button
                type="button"
                onClick={fecharDock}
                className="vitral-focus px-2.5 py-1 rounded border border-[#463a35] text-[#bfb3a4] hover:text-[#f2e7ce]"
              >
                Recolher ↓
              </button>
            </div>
          </div>

          <div className="max-w-[1600px] w-full mx-auto overflow-y-auto vitral-scroll p-3.5">
            {aba === 'pulso' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {nos.map(n => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      aoNavegar('torre');
                      setAberto(false);
                    }}
                    className="vitral-focus text-left p-2.5 rounded border border-white/[0.08] bg-[#1c1616] hover:border-[#8a642c] space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#f2e7ce] truncate">{n.nome}</span>
                      <span
                        className={`font-mono-vitral text-[11px] ${
                          n.estado === 'RUNNING' ? 'text-[#7be08a]' : 'text-[#9e9183]'
                        }`}
                      >
                        {n.estado}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#bfb3a4] truncate">
                      {n.atividadeAtual || n.resumo || n.faseAtual || 'Ocioso'}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {aba === 'tokens' && (
              <div className="overflow-x-auto vitral-scroll">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[#9e9183]">
                      <th className="py-1.5 px-2 font-medium">Nó</th>
                      <th className="py-1.5 px-2 font-medium">Modelo</th>
                      <th className="py-1.5 px-2 font-medium">Hoje (In / Out)</th>
                      <th className="py-1.5 px-2 font-medium">Sessão (In / Out)</th>
                      <th className="py-1.5 px-2 font-medium">Cache Hit</th>
                      <th className="py-1.5 px-2 font-medium">Turnos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {nos.map(n => (
                      <tr key={n.id}>
                        <td className="py-1.5 px-2 text-[#f2e7ce] font-medium">{n.nome}</td>
                        <td className="py-1.5 px-2 font-mono-vitral text-[#bfb3a4]">{n.modelo}</td>
                        <td className="py-1.5 px-2 font-mono-vitral text-[#e2ba5d]">
                          {n.tokens
                            ? `${formatarTokensCurtos(n.tokens.entradaHoje)} / ${formatarTokensCurtos(n.tokens.saidaHoje)}`
                            : '-'}
                        </td>
                        <td className="py-1.5 px-2 font-mono-vitral text-[#bfb3a4]">
                          {n.tokens
                            ? `${formatarTokensCurtos(n.tokens.entradaTotal)} / ${formatarTokensCurtos(n.tokens.saidaTotal)}`
                            : '-'}
                        </td>
                        <td className="py-1.5 px-2 font-mono-vitral text-[#7be08a]">
                          {n.tokens ? `${n.tokens.taxaCachePct}%` : '-'}
                        </td>
                        <td className="py-1.5 px-2 font-mono-vitral text-[#9e9183]">
                          {n.tokens ? `${n.tokens.turnosHoje} / ${n.tokens.turnosTotal}` : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {aba === 'revisao' && (
              <div className="space-y-2">
                {pendentesRevisao.length === 0 ? (
                  <div className="text-xs text-[#7be08a] py-2">Nenhuma entrega pendente de revisão.</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                    {pendentesRevisao.slice(0, 6).map(o => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          aoNavegar('revisao');
                          setAberto(false);
                        }}
                        className="vitral-focus text-left p-2.5 rounded border border-[#8a642c]/60 bg-[#1c1616] hover:border-[#e2ba5d] space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between font-mono-vitral">
                          <span className="text-[#e2ba5d]">{o.id}</span>
                          <span className="text-[#9e9183]">{o.referenciaBoard || o.timeId}</span>
                        </div>
                        <div className="text-[#f2e7ce] truncate">{o.titulo}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {aba === 'resumo' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                <div className="lg:col-span-6 space-y-2">
                  <div className="text-[11px] uppercase tracking-wider text-[#e2ba5d]">
                    Linha do Tempo Recente ({(estado.timeline ?? []).length})
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto vitral-scroll pr-1">
                    {(estado.timeline ?? []).slice(0, 10).map(ev => {
                      const destino: VisaoAtiva =
                        ev.tipo === 'ordem'
                          ? 'ordens'
                          : ev.tipo === 'evidencia'
                            ? 'evidencias'
                            : ev.tipo === 'aprovacao'
                              ? 'aprovacoes'
                              : 'mural';
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => {
                            aoNavegar(destino);
                            setAberto(false);
                          }}
                          className="vitral-focus w-full text-left p-2 rounded border border-white/[0.06] bg-[#1c1616] hover:border-[#8a642c] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[#f2e7ce] font-medium truncate">{ev.titulo}</div>
                            <div className="text-[11px] text-[#9e9183] truncate">{ev.detalhe}</div>
                          </div>
                          <span className="font-mono-vitral text-[10px] text-[#e2ba5d] shrink-0">
                            {ev.data.slice(5, 16).replace('T', ' ')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wider text-[#e2ba5d]">
                      Ordens por Status ({estado.metricas?.totalOrdens ?? estado.ordens.length})
                    </div>
                    {Object.entries(estado.metricas?.porStatus ?? {}).map(([st, qtd]) => {
                      const total = Math.max(1, estado.metricas?.totalOrdens ?? 1);
                      const pct = Math.round((qtd / total) * 100);
                      return (
                        <div key={st} className="space-y-0.5">
                          <div className="flex justify-between font-mono-vitral text-[11px]">
                            <span className="text-[#f2e7ce]">{st}</span>
                            <span className="text-[#bfb3a4]">{qtd} ({pct}%)</span>
                          </div>
                          <div className="h-1.5 rounded bg-[#1c1616] overflow-hidden">
                            <div className="h-full bg-[#e2ba5d]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wider text-[#e2ba5d]">
                      Top Times &amp; Repositórios
                    </div>
                    <div className="space-y-1">
                      {Object.entries(estado.metricas?.porTime ?? {}).slice(0, 4).map(([tm, qtd]) => (
                        <div key={tm} className="flex justify-between font-mono-vitral text-[11px] bg-[#1c1616] px-2 py-1 rounded">
                          <span className="text-[#f2e7ce] truncate">{tm}</span>
                          <span className="text-[#e2ba5d]">{qtd}</span>
                        </div>
                      ))}
                      {(estado.metricas?.porRepositorio ?? []).slice(0, 4).map(r => (
                        <div key={r.repositorio} className="flex justify-between font-mono-vitral text-[11px] bg-[#1c1616] px-2 py-1 rounded">
                          <span className="text-[#bfb3a4] truncate">{r.repositorio}</span>
                          <span className="text-[#7be08a]">{r.total}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="max-w-[1600px] mx-auto px-3 sm:px-5 h-10 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto vitral-scroll">
          <button
            type="button"
            onClick={() => {
              setAba('pulso');
              setFixadoAberto(true);
              setAberto(true);
            }}
            className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1c1616] border border-white/[0.08] hover:border-[#8a642c] whitespace-nowrap"
          >
            <span className={`w-2 h-2 rounded-full ${ativos.length > 0 ? 'bg-[#7be08a] v-pulse-dot' : 'bg-[#e2ba5d]'}`} />
            <span className="text-[#f2e7ce]">
              {ativos.length > 0 ? `${ativos.length} ativo(s): ${ativos.map(a => a.nome).join(', ')}` : 'Frota em espera'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAba('revisao');
              setFixadoAberto(true);
              setAberto(true);
            }}
            className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1c1616] border border-white/[0.08] hover:border-[#8a642c] whitespace-nowrap"
          >
            <span className="font-mono-vitral text-[#e2ba5d]">{pendentesRevisao.length}</span>
            <span className="text-[#bfb3a4]">para revisão</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAba('tokens');
              setFixadoAberto(true);
              setAberto(true);
            }}
            className="vitral-focus hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1c1616] border border-white/[0.08] hover:border-[#8a642c] whitespace-nowrap font-mono-vitral"
          >
            <span className="text-[#9e9183]">Hoje:</span>
            <span className="text-[#e2ba5d]">
              {formatarTokensCurtos(entradaHoje)} in / {formatarTokensCurtos(saidaHoje)} out
            </span>
            <span className="text-[#7be08a]">({cachePctGeral}% cache)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAba('resumo');
              setFixadoAberto(true);
              setAberto(true);
            }}
            className="vitral-focus hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1c1616] border border-white/[0.08] hover:border-[#8a642c] whitespace-nowrap text-[#bfb3a4]"
          >
            <span>Timeline &amp; Métricas</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            if (aberto) {
              fecharDock();
            } else {
              setFixadoAberto(true);
              setAberto(true);
            }
          }}
          className="vitral-focus px-2.5 py-1 rounded border border-[#8a642c]/70 bg-[#29211f] text-[#e2ba5d] shrink-0"
        >
          {aberto ? 'Recolher ↓' : 'Dock ↑'}
        </button>
      </div>
    </footer>
  );
}
