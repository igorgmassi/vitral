import { useState } from 'react';
import type { SwarmEnxame } from '../types';

const WORKER_STATUS: Record<string, { cls: string; dot: string }> = {
  working: { cls: 'text-v-ok border-v-ok/50 bg-v-ok/10', dot: 'bg-v-ok v-pulse-dot' },
  waiting: { cls: 'text-v-accent border-v-accent-dim bg-v-elev', dot: 'bg-v-accent' },
  stopped: { cls: 'text-v-muted border-v-border bg-v-surface', dot: 'bg-v-dim' },
  killed: { cls: 'text-v-err border-v-crimson bg-v-blood/60', dot: 'bg-v-err' },
};

interface Props {
  nomeProjeto: string;
  swarms: SwarmEnxame[];
  swarmSelecionadoId: string | null;
  aoSelecionarSwarm: (id: string) => void;
}

export function SwarmView({ nomeProjeto, swarms, swarmSelecionadoId, aoSelecionarSwarm }: Props) {
  const [filtroWorker, setFiltroWorker] = useState<string>('todos');

  if (swarms.length === 0) {
    return (
      <section className="max-w-3xl mx-auto py-8">
        <div className="bg-v-surface border border-v-accent-dim/60 rounded-lg p-6 text-center space-y-3">
          <h2 className="font-serif-vitral text-lg text-v-accent">Nenhum Swarm Ativo em {nomeProjeto}</h2>
          <p className="text-xs text-v-muted max-w-xl mx-auto">
            O Vitral monitora automaticamente{' '}
            <code className="font-mono-vitral text-v-accent">.system_generated/swarm/</code> (
            <code className="font-mono-vitral">members.json</code>,{' '}
            <code className="font-mono-vitral">plan.json</code>,{' '}
            <code className="font-mono-vitral">board.jsonl</code>). Quando você ativar{' '}
            <code className="font-mono-vitral text-v-ok">/swarm</code> em uma sessão deste projeto, os workers e o
            mural interno aparecerão aqui automaticamente.
          </p>
        </div>
      </section>
    );
  }

  const ativo = swarms.find(s => s.id === swarmSelecionadoId) ?? swarms[0];
  const workingC = ativo.workers.filter(w => w.estado === 'working').length;
  const waitingC = ativo.workers.filter(w => w.estado === 'waiting').length;
  const stoppedC = ativo.workers.filter(w => w.estado === 'stopped').length;
  const msgs = ativo.quadro.filter(
    m => filtroWorker === 'todos' || m.de === filtroWorker || m.para.includes(filtroWorker),
  );

  return (
    <section className="space-y-4">
      <div className="bg-v-surface border border-v-accent-dim/70 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {swarms.map(sw => (
              <button
                key={sw.id}
                type="button"
                onClick={() => {
                  setFiltroWorker('todos');
                  aoSelecionarSwarm(sw.id);
                }}
                className={`vitral-focus px-3 py-1.5 rounded text-xs border ${
                  sw.id === ativo.id
                    ? 'border-v-accent bg-v-elev text-v-accent font-medium'
                    : 'border-v-border bg-v-card text-v-muted'
                }`}
              >
                {sw.timeIdVinculado ? `${sw.timeIdVinculado} · ` : ''}
                {sw.titulo}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-vitral">
            <span className="px-2.5 py-1 rounded-full border border-v-ok/50 bg-v-ok/10 text-v-ok">
              {workingC} working
            </span>
            <span className="px-2.5 py-1 rounded-full border border-v-accent-dim bg-v-elev text-v-accent">
              {waitingC} waiting ($0)
            </span>
            {stoppedC > 0 && (
              <span className="px-2.5 py-1 rounded-full border border-v-border bg-v-card text-v-muted">
                {stoppedC} stopped
              </span>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-v-subtle">
          <h2 className="font-serif-vitral text-base text-v-accent">{ativo.titulo}</h2>
          <p className="text-xs text-v-muted mt-0.5">{ativo.objetivo}</p>
        </div>

        {ativo.grupos.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {ativo.grupos.map((g, i) => {
              const pct = Math.round((g.feito / Math.max(1, g.total)) * 100);
              return (
                <div key={i} className="bg-v-card border border-v-subtle rounded p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-v-ivory font-medium truncate">{g.nome}</span>
                    <span className="font-mono-vitral text-v-accent">
                      {g.feito}/{g.total}
                    </span>
                  </div>
                  <div className="h-1.5 rounded bg-v-bg overflow-hidden">
                    <div
                      className={`h-full ${pct === 100 ? 'bg-v-ok' : 'bg-v-accent'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-3 content-start">
          {ativo.workers.map(w => {
            const st = WORKER_STATUS[w.estado] ?? WORKER_STATUS.waiting;
            return (
              <article
                key={w.id}
                className={`bg-v-card border ${
                  w.estado === 'working' ? 'border-v-ok/50' : 'border-v-subtle'
                } rounded-lg p-3.5 space-y-2.5`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-vitral text-sm font-semibold text-v-accent">@{w.id}</span>
                      <span className="text-xs text-v-dim">{w.papel}</span>
                    </div>
                    <div className="font-mono-vitral text-xs text-v-dim mt-0.5">ws: {w.workspace}</div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-xs font-mono-vitral ${st.cls}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                    <span>{w.estado}</span>
                  </span>
                </div>
                <div className="p-2.5 rounded bg-v-surface border border-v-subtle text-xs text-v-ivory">
                  {w.foco}
                </div>
                <div className="flex items-center justify-between text-xs font-mono-vitral text-v-dim">
                  <span>modelo: {w.modelo}</span>
                  <span>{w.ultimaAtividade}</span>
                </div>
              </article>
            );
          })}
        </div>

        <div className="xl:col-span-5 bg-v-surface border border-v-subtle rounded-lg p-4 space-y-3">
          <div className="pb-2 border-b border-v-subtle">
            <h3 className="font-serif-vitral text-sm text-v-accent tracking-wider">Mural Interno (board.jsonl)</h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setFiltroWorker('todos')}
              className={`vitral-focus px-2 py-0.5 rounded text-xs border ${
                filtroWorker === 'todos' ? 'border-v-accent-dim bg-v-elev text-v-accent' : 'border-v-border text-v-muted'
              }`}
            >
              Todos
            </button>
            {ativo.workers.map(w => (
              <button
                key={w.id}
                type="button"
                onClick={() => setFiltroWorker(w.id)}
                className={`vitral-focus px-2 py-0.5 rounded text-xs font-mono-vitral border ${
                  filtroWorker === w.id ? 'border-v-accent-dim bg-v-elev text-v-accent' : 'border-v-border text-v-muted'
                }`}
              >
                @{w.id}
              </button>
            ))}
          </div>
          <div className="space-y-2 max-h-96 overflow-y-auto vitral-scroll pr-1">
            {msgs.map(m => (
              <div key={m.id} className="bg-v-card border border-v-subtle rounded p-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between font-mono-vitral">
                  <span className="text-v-ivory">
                    @{m.de} → <span className="text-v-accent">{m.para}</span>
                  </span>
                  <span className="text-v-dim">{m.hora}</span>
                </div>
                <p className="text-v-muted">{m.texto}</p>
              </div>
            ))}
            {msgs.length === 0 && <div className="text-xs text-v-dim py-4 text-center">Sem mensagens.</div>}
          </div>
        </div>
      </div>
    </section>
  );
}
