import { useCallback, useEffect, useState } from 'react';
import { buscarFinOpsApi, buscarOtlpFinOpsApi } from '../api';
import { formatarTokensCurtos } from '../notificacoes';
import type { RelatorioFinOps } from '../types';

interface Props {
  slugProjeto: string;
  nomeProjeto: string;
  aoNotificar: (msg: string) => void;
}

export function FinOpsView({ slugProjeto, nomeProjeto, aoNotificar }: Props) {
  const [relatorio, setRelatorio] = useState<RelatorioFinOps | null>(null);
  const [carregando, setCarregando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await buscarFinOpsApi(slugProjeto);
      setRelatorio(res);
    } catch (e) {
      aoNotificar(`Erro ao carregar FinOps: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setCarregando(false);
    }
  }, [slugProjeto, aoNotificar]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function exportarOtelJson() {
    try {
      const otlp = await buscarOtlpFinOpsApi(slugProjeto);
      const json = JSON.stringify(otlp, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vitral-otel-${slugProjeto}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      aoNotificar(`Spans OTel GenAI exportados (vitral-otel-${slugProjeto}.json)`);
    } catch (e) {
      aoNotificar(`Falha ao exportar OTel: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const totalTokens = relatorio
    ? relatorio.totalTokensEntrada + relatorio.totalTokensSaida + relatorio.totalTokensCache
    : 0;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-v-surface border border-v-subtle rounded-lg p-3.5 text-xs">
        <div>
          <h2 className="font-serif-vitral text-base text-v-accent tracking-wide">
            FinOps &amp; Observabilidade OTel GenAI — {nomeProjeto}
          </h2>
          <p className="text-[11px] text-v-dim">
            Estimativa de custo por modelo, eficiência de cache de prompt e spans compatíveis com OpenTelemetry GenAI.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={carregando}
            onClick={carregar}
            className="vitral-focus px-2.5 py-1.5 rounded border border-v-border bg-v-card text-v-muted hover:text-v-ivory"
          >
            {carregando ? '...' : '↻ Atualizar'}
          </button>
          <button
            type="button"
            onClick={exportarOtelJson}
            className="vitral-focus px-3 py-1.5 rounded border border-v-accent-dim bg-v-elev text-v-accent font-medium"
          >
            Exportar OTel GenAI (JSON)
          </button>
        </div>
      </div>

      {!relatorio ? (
        <div className="bg-v-surface border border-v-subtle rounded-lg p-6 text-xs text-v-dim text-center">
          Carregando métricas FinOps...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-v-surface border border-v-subtle rounded-lg p-3.5">
              <div className="text-[11px] text-v-dim uppercase tracking-wider">Custo Estimado</div>
              <div className="font-serif-vitral text-xl text-v-accent mt-1">
                ${relatorio.custoTotalEstimadoUsd.toFixed(2)}
              </div>
              <div className="text-[11px] text-v-muted mt-0.5">USD (sessões ativas/histórico)</div>
            </div>

            <div className="bg-v-surface border border-v-subtle rounded-lg p-3.5">
              <div className="text-[11px] text-v-dim uppercase tracking-wider">Economia c/ Cache</div>
              <div className="font-serif-vitral text-xl text-v-ok mt-1">
                ${relatorio.economiaCacheEstimadaUsd.toFixed(2)}
              </div>
              <div className="text-[11px] text-v-muted mt-0.5">
                {formatarTokensCurtos(relatorio.totalTokensCache)} em cache
              </div>
            </div>

            <div className="bg-v-surface border border-v-subtle rounded-lg p-3.5">
              <div className="text-[11px] text-v-dim uppercase tracking-wider">Cache Hit Médio</div>
              <div className="font-serif-vitral text-xl text-v-ivory mt-1">
                {relatorio.taxaCacheMediaPct}%
              </div>
              <div className="w-full h-1.5 rounded bg-v-bg mt-2 overflow-hidden">
                <div
                  className="h-full bg-v-ok"
                  style={{ width: `${Math.min(100, relatorio.taxaCacheMediaPct)}%` }}
                />
              </div>
            </div>

            <div className="bg-v-surface border border-v-subtle rounded-lg p-3.5">
              <div className="text-[11px] text-v-dim uppercase tracking-wider">Volume Total</div>
              <div className="font-serif-vitral text-xl text-v-ivory mt-1">
                {formatarTokensCurtos(totalTokens)}
              </div>
              <div className="font-mono-vitral text-[11px] text-v-dim mt-0.5">
                in {formatarTokensCurtos(relatorio.totalTokensEntrada)} · out{' '}
                {formatarTokensCurtos(relatorio.totalTokensSaida)}
              </div>
            </div>

            <div className="bg-v-surface border border-v-subtle rounded-lg p-3.5">
              <div className="text-[11px] text-v-dim uppercase tracking-wider">Spans OTel GenAI</div>
              <div className="font-serif-vitral text-xl text-v-ivory mt-1">
                {relatorio.spansOtel.length}
              </div>
              <div className="text-[11px] text-v-muted mt-0.5">Pronto p/ coletor OTLP</div>
            </div>
          </div>

          <div className="bg-v-surface border border-v-accent-dim/60 rounded-lg p-3.5 space-y-2 text-xs">
            <div className="font-serif-vitral text-sm text-v-accent">Recomendações de Calibração</div>
            <ul className="space-y-1.5">
              {relatorio.recomendacoes.map((rec, i) => (
                <li key={i} className="flex items-start gap-2 text-v-ivory">
                  <span className="text-v-accent shrink-0">•</span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="bg-v-surface border border-v-subtle rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-v-subtle bg-v-card flex items-center justify-between text-xs">
                <span className="font-serif-vitral text-v-accent">Consumo &amp; Custo por Agente</span>
                <span className="font-mono-vitral text-v-dim">{relatorio.porNo.length} nós</span>
              </div>
              <div className="overflow-x-auto vitral-scroll max-h-96">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-v-subtle bg-v-bg/50 text-[11px] text-v-dim uppercase">
                    <tr>
                      <th className="px-3.5 py-2">Agente</th>
                      <th className="px-3 py-2">Modelo</th>
                      <th className="px-3 py-2">Turnos</th>
                      <th className="px-3 py-2">Cache Hit</th>
                      <th className="px-3 py-2 text-right">Custo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-v-subtle">
                    {relatorio.porNo.map(n => (
                      <tr key={n.id} className="hover:bg-v-card/60">
                        <td className="px-3.5 py-2 font-medium text-v-ivory">{n.nome}</td>
                        <td className="px-3 py-2 font-mono-vitral text-[11px] text-v-muted">{n.modelo}</td>
                        <td className="px-3 py-2 font-mono-vitral text-v-muted">{n.turnos}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`font-mono-vitral text-[11px] ${
                              n.taxaCachePct >= 70
                                ? 'text-v-ok'
                                : n.taxaCachePct >= 45
                                  ? 'text-v-accent'
                                  : 'text-v-dim'
                            }`}
                          >
                            {n.taxaCachePct}%
                          </span>
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono-vitral text-v-accent">
                          ${n.custoEstimadoUsd.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-v-surface border border-v-subtle rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-v-subtle bg-v-card flex items-center justify-between text-xs">
                <span className="font-serif-vitral text-v-accent">Telemetria por Ordem (ORD)</span>
                <span className="font-mono-vitral text-v-dim">{relatorio.porOrdem.length} ordens</span>
              </div>
              <div className="overflow-x-auto vitral-scroll max-h-96">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-v-subtle bg-v-bg/50 text-[11px] text-v-dim uppercase">
                    <tr>
                      <th className="px-3.5 py-2">Ordem</th>
                      <th className="px-3 py-2">Time</th>
                      <th className="px-3 py-2">Comp.</th>
                      <th className="px-3 py-2">Review</th>
                      <th className="px-3.5 py-2 text-right">Duração</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-v-subtle">
                    {relatorio.porOrdem.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-v-dim">
                          Nenhuma ordem registrada neste projeto ainda.
                        </td>
                      </tr>
                    ) : (
                      relatorio.porOrdem.map(o => (
                        <tr key={o.ordemId} className="hover:bg-v-card/60">
                          <td className="px-3.5 py-2">
                            <div className="font-mono-vitral text-v-accent">{o.ordemId}</div>
                            <div className="text-[11px] text-v-muted truncate max-w-[200px]">{o.titulo}</div>
                          </td>
                          <td className="px-3 py-2 font-mono-vitral text-v-muted">{o.timeId}</td>
                          <td className="px-3 py-2 font-mono-vitral text-v-ivory">{o.complexidade}</td>
                          <td className="px-3 py-2 font-mono-vitral text-v-muted">
                            {o.rodadasReview !== null ? `${o.rodadasReview}x` : '-'}
                          </td>
                          <td className="px-3.5 py-2 text-right font-mono-vitral text-v-dim">
                            {o.duracaoMinutos !== null ? `${o.duracaoMinutos}m` : o.status}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
