import { useState } from 'react';
import type { SwarmEnxame } from '../types';

const WORKER_STATUS: Record<string, { cls: string; dot: string }> = {
  working: { cls: 'text-[#7be08a] border-[#7be08a]/50 bg-[#7be08a]/10', dot: 'bg-[#7be08a] v-pulse-dot' },
  waiting: { cls: 'text-[#e2ba5d] border-[#8a642c] bg-[#29211f]', dot: 'bg-[#e2ba5d]' },
  stopped: { cls: 'text-[#bfb3a4] border-[#463a35] bg-[#110d0e]', dot: 'bg-[#9e9183]' },
  killed: { cls: 'text-[#f08a96] border-[#961b26] bg-[#470b12]/60', dot: 'bg-[#f08a96]' },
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
        <div className="bg-[#110d0e] border border-[#8a642c]/60 rounded-lg p-6 text-center space-y-3">
          <h2 className="font-serif-vitral text-lg text-[#e2ba5d]">Nenhum Swarm Ativo em {nomeProjeto}</h2>
          <p className="text-xs text-[#bfb3a4] max-w-xl mx-auto">
            O Vitral monitora automaticamente{' '}
            <code className="font-mono-vitral text-[#e2ba5d]">.system_generated/swarm/</code> (
            <code className="font-mono-vitral">members.json</code>,{' '}
            <code className="font-mono-vitral">plan.json</code>,{' '}
            <code className="font-mono-vitral">board.jsonl</code>). Quando você ativar{' '}
            <code className="font-mono-vitral text-[#7be08a]">/swarm</code> em uma sessão deste projeto, os workers e o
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
      <div className="bg-[#110d0e] border border-[#8a642c]/70 rounded-lg p-4 space-y-3">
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
                    ? 'border-[#e2ba5d] bg-[#29211f] text-[#e2ba5d] font-medium'
                    : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4]'
                }`}
              >
                {sw.timeIdVinculado ? `${sw.timeIdVinculado} · ` : ''}
                {sw.titulo}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-vitral">
            <span className="px-2.5 py-1 rounded-full border border-[#7be08a]/50 bg-[#7be08a]/10 text-[#7be08a]">
              {workingC} working
            </span>
            <span className="px-2.5 py-1 rounded-full border border-[#8a642c] bg-[#29211f] text-[#e2ba5d]">
              {waitingC} waiting ($0)
            </span>
            {stoppedC > 0 && (
              <span className="px-2.5 py-1 rounded-full border border-[#463a35] bg-[#1c1616] text-[#bfb3a4]">
                {stoppedC} stopped
              </span>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-white/[0.08]">
          <h2 className="font-serif-vitral text-base text-[#e2ba5d]">{ativo.titulo}</h2>
          <p className="text-xs text-[#bfb3a4] mt-0.5">{ativo.objetivo}</p>
        </div>

        {ativo.grupos.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {ativo.grupos.map((g, i) => {
              const pct = Math.round((g.feito / Math.max(1, g.total)) * 100);
              return (
                <div key={i} className="bg-[#1c1616] border border-white/[0.08] rounded p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#f2e7ce] font-medium truncate">{g.nome}</span>
                    <span className="font-mono-vitral text-[#e2ba5d]">
                      {g.feito}/{g.total}
                    </span>
                  </div>
                  <div className="h-1.5 rounded bg-[#080607] overflow-hidden">
                    <div
                      className={`h-full ${pct === 100 ? 'bg-[#7be08a]' : 'bg-[#e2ba5d]'}`}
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
                className={`bg-[#1c1616] border ${
                  w.estado === 'working' ? 'border-[#7be08a]/50' : 'border-white/[0.08]'
                } rounded-lg p-3.5 space-y-2.5`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-vitral text-sm font-semibold text-[#e2ba5d]">@{w.id}</span>
                      <span className="text-xs text-[#9e9183]">{w.papel}</span>
                    </div>
                    <div className="font-mono-vitral text-xs text-[#9e9183] mt-0.5">ws: {w.workspace}</div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-xs font-mono-vitral ${st.cls}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                    <span>{w.estado}</span>
                  </span>
                </div>
                <div className="p-2.5 rounded bg-[#110d0e] border border-white/[0.06] text-xs text-[#f2e7ce]">
                  {w.foco}
                </div>
                <div className="flex items-center justify-between text-xs font-mono-vitral text-[#9e9183]">
                  <span>modelo: {w.modelo}</span>
                  <span>{w.ultimaAtividade}</span>
                </div>
              </article>
            );
          })}
        </div>

        <div className="xl:col-span-5 bg-[#110d0e] border border-white/[0.08] rounded-lg p-4 space-y-3">
          <div className="pb-2 border-b border-white/[0.08]">
            <h3 className="font-serif-vitral text-sm text-[#e2ba5d] tracking-wider">Mural Interno (board.jsonl)</h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setFiltroWorker('todos')}
              className={`vitral-focus px-2 py-0.5 rounded text-xs border ${
                filtroWorker === 'todos' ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]' : 'border-[#463a35] text-[#bfb3a4]'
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
                  filtroWorker === w.id ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]' : 'border-[#463a35] text-[#bfb3a4]'
                }`}
              >
                @{w.id}
              </button>
            ))}
          </div>
          <div className="space-y-2 max-h-96 overflow-y-auto vitral-scroll pr-1">
            {msgs.map(m => (
              <div key={m.id} className="bg-[#1c1616] border border-white/[0.08] rounded p-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between font-mono-vitral">
                  <span className="text-[#f2e7ce]">
                    @{m.de} → <span className="text-[#e2ba5d]">{m.para}</span>
                  </span>
                  <span className="text-[#9e9183]">{m.hora}</span>
                </div>
                <p className="text-[#bfb3a4]">{m.texto}</p>
              </div>
            ))}
            {msgs.length === 0 && <div className="text-xs text-[#9e9183] py-4 text-center">Sem mensagens.</div>}
          </div>
        </div>
      </div>
    </section>
  );
}
