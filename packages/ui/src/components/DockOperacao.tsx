import { useEffect, useRef, useState } from 'react';
import type { EstiloHud } from '../customizacao';
import { formatarTokensCurtos } from '../notificacoes';
import type { EstadoProjetoCompleto, VisaoAtiva } from '../types';

interface Props {
  estado: EstadoProjetoCompleto | null;
  expandirNoHover?: boolean;
  mostrarTelemetria?: boolean;
  estiloHud?: EstiloHud;
  aoNavegar: (visao: VisaoAtiva) => void;
}

export function DockOperacao({
  estado,
  expandirNoHover = true,
  mostrarTelemetria = true,
  estiloHud = 'flutuante',
  aoNavegar,
}: Props) {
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
    }, 220);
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
      role="region"
      aria-label="Dock operacional"
      onMouseLeave={aoSairMouse}
      className="relative shrink-0 z-30 border-t border-v-subtle bg-v-surface/95 backdrop-blur shadow-2xl"
    >
      {aberto && (
        <div
          onMouseEnter={cancelarTimers}
          className="v-dock-up absolute bottom-full left-0 right-0 z-40 border-t border-b border-v-accent-dim/70 bg-v-surface/98 backdrop-blur-md shadow-2xl max-h-[45vh] flex flex-col"
        >
          <div className="max-w-[1600px] w-full mx-auto px-4 py-2 bg-v-card border-b border-v-subtle flex flex-wrap items-center justify-between gap-2 text-xs">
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
                      ? 'border-v-accent-dim bg-v-elev text-v-accent'
                      : 'border-v-border bg-v-surface text-v-muted hover:text-v-ivory'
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
                    ? 'border-v-accent-dim bg-v-elev text-v-accent'
                    : 'border-v-border bg-v-surface text-v-dim hover:text-v-ivory'
                }`}
              >
                {fixadoAberto ? 'Fixado' : 'Fixar'}
              </button>
              <button
                type="button"
                onClick={fecharDock}
                className="vitral-focus px-2.5 py-1 rounded border border-v-border text-v-muted hover:text-v-ivory"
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
                    className="vitral-focus text-left p-2.5 rounded border border-v-subtle bg-v-card hover:border-v-accent-dim space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-v-ivory truncate">{n.nome}</span>
                      <span
                        className={`font-mono-vitral text-[11px] ${
                          n.estado === 'RUNNING' ? 'text-v-ok' : 'text-v-dim'
                        }`}
                      >
                        {n.estado}
                      </span>
                    </div>
                    <div className="text-[11px] text-v-muted truncate">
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
                    <tr className="border-b border-v-subtle text-v-dim">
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
                        <td className="py-1.5 px-2 text-v-ivory font-medium">{n.nome}</td>
                        <td className="py-1.5 px-2 font-mono-vitral text-v-muted">{n.modelo}</td>
                        <td className="py-1.5 px-2 font-mono-vitral text-v-accent">
                          {n.tokens
                            ? `${formatarTokensCurtos(n.tokens.entradaHoje)} / ${formatarTokensCurtos(n.tokens.saidaHoje)}`
                            : '-'}
                        </td>
                        <td className="py-1.5 px-2 font-mono-vitral text-v-muted">
                          {n.tokens
                            ? `${formatarTokensCurtos(n.tokens.entradaTotal)} / ${formatarTokensCurtos(n.tokens.saidaTotal)}`
                            : '-'}
                        </td>
                        <td className="py-1.5 px-2 font-mono-vitral text-v-ok">
                          {n.tokens ? `${n.tokens.taxaCachePct}%` : '-'}
                        </td>
                        <td className="py-1.5 px-2 font-mono-vitral text-v-dim">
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
                  <div className="text-xs text-v-ok py-2">Nenhuma entrega pendente de revisão.</div>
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
                        className="vitral-focus text-left p-2.5 rounded border border-v-accent-dim/60 bg-v-card hover:border-v-accent space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between font-mono-vitral">
                          <span className="text-v-accent">{o.id}</span>
                          <span className="text-v-dim">{o.referenciaBoard || o.timeId}</span>
                        </div>
                        <div className="text-v-ivory truncate">{o.titulo}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {aba === 'resumo' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                <div className="lg:col-span-6 space-y-2">
                  <div className="text-[11px] uppercase tracking-wider text-v-accent">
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
                          className="vitral-focus w-full text-left p-2 rounded border border-v-subtle bg-v-card hover:border-v-accent-dim flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-v-ivory font-medium truncate">{ev.titulo}</div>
                            <div className="text-[11px] text-v-dim truncate">{ev.detalhe}</div>
                          </div>
                          <span className="font-mono-vitral text-[10px] text-v-accent shrink-0">
                            {ev.data.slice(5, 16).replace('T', ' ')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wider text-v-accent">
                      Ordens por Status ({estado.metricas?.totalOrdens ?? estado.ordens.length})
                    </div>
                    {Object.entries(estado.metricas?.porStatus ?? {}).map(([st, qtd]) => {
                      const total = Math.max(1, estado.metricas?.totalOrdens ?? 1);
                      const pct = Math.round((qtd / total) * 100);
                      return (
                        <div key={st} className="space-y-0.5">
                          <div className="flex justify-between font-mono-vitral text-[11px]">
                            <span className="text-v-ivory">{st}</span>
                            <span className="text-v-muted">{qtd} ({pct}%)</span>
                          </div>
                          <div className="h-1.5 rounded bg-v-card overflow-hidden">
                            <div className="h-full bg-v-accent" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wider text-v-accent">
                      Top Times &amp; Repositórios
                    </div>
                    <div className="space-y-1">
                      {Object.entries(estado.metricas?.porTime ?? {}).slice(0, 4).map(([tm, qtd]) => (
                        <div key={tm} className="flex justify-between font-mono-vitral text-[11px] bg-v-card px-2 py-1 rounded">
                          <span className="text-v-ivory truncate">{tm}</span>
                          <span className="text-v-accent">{qtd}</span>
                        </div>
                      ))}
                      {(estado.metricas?.porRepositorio ?? []).slice(0, 4).map(r => (
                        <div key={r.repositorio} className="flex justify-between font-mono-vitral text-[11px] bg-v-card px-2 py-1 rounded">
                          <span className="text-v-muted truncate">{r.repositorio}</span>
                          <span className="text-v-ok">{r.total}</span>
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

      <div
        onMouseEnter={aoEntrarMouse}
        className="max-w-[1600px] mx-auto px-3 sm:px-5 h-9 flex items-center justify-between gap-2 text-[11px]"
      >
        <div className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto vitral-scroll">
          <button
            type="button"
            onClick={() => {
              setAba('pulso');
              setFixadoAberto(true);
              setAberto(true);
            }}
            className="vitral-focus inline-flex items-center gap-1.5 text-v-ivory hover:text-v-accent whitespace-nowrap transition-colors"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${ativos.length > 0 ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`} />
            <span>
              {ativos.length > 0 ? `${ativos.length} ativo(s): ${ativos.map(a => a.nome).join(', ')}` : 'Frota em espera'}
            </span>
          </button>

          {mostrarTelemetria && (
            <>
              <span className="hidden sm:inline text-v-dim">·</span>

              <button
                type="button"
                onClick={() => {
                  setAba('tokens');
                  setFixadoAberto(true);
                  setAberto(true);
                }}
                className="vitral-focus hidden sm:inline-flex items-center gap-1 font-mono-vitral text-v-muted hover:text-v-ivory whitespace-nowrap transition-colors"
              >
                <span>{formatarTokensCurtos(entradaHoje)} in</span>
                <span className="text-v-ok">({cachePctGeral}% cache)</span>
              </button>
            </>
          )}

          <span className="text-v-dim">·</span>

          <button
            type="button"
            onClick={() => {
              setAba('revisao');
              setFixadoAberto(true);
              setAberto(true);
            }}
            className={`vitral-focus inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
              pendentesRevisao.length > 0 ? 'text-v-accent font-medium hover:underline' : 'text-v-dim hover:text-v-ivory'
            }`}
          >
            <span className="font-mono-vitral">{pendentesRevisao.length}</span>
            <span>p/ revisão</span>
          </button>

          <span className="hidden md:inline text-v-dim">·</span>

          <button
            type="button"
            onClick={() => {
              setAba('resumo');
              setFixadoAberto(true);
              setAberto(true);
            }}
            className="vitral-focus hidden md:inline-flex items-center text-v-dim hover:text-v-ivory whitespace-nowrap transition-colors"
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
          className={`vitral-focus px-3 py-0.5 border border-v-subtle hover:border-v-accent-dim text-v-muted hover:text-v-accent shrink-0 transition-colors ${
            estiloHud === 'flutuante' ? 'rounded-full bg-v-card/70' : 'rounded'
          }`}
        >
          {aberto ? 'Recolher ↓' : 'Dock ↑'}
        </button>
      </div>
    </footer>
  );
}
