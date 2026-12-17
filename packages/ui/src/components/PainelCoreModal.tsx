import { useCallback, useEffect, useState } from 'react';
import { buscarPainelCoreApi, confirmarSyncSateliteCoreApi, responderAprovacaoApi } from '../api';
import type { PainelCoreConsolidado, ProjetoTorreVivo } from '../types';

interface Props {
  aberto: boolean;
  projetoCore: ProjetoTorreVivo;
  aoFechar: () => void;
  aoAbrirDespacho: () => void;
  aoAbrirProjeto: (slug: string) => void;
  aoNotificar?: (msg: string) => void;
  aoAtualizar?: () => void;
}

type AbaPainelCore = 'resumo' | 'aprs' | 'propagacoes';

function formatarUsd(v: number): string {
  return `$${v.toFixed(2)}`;
}

function formatarDataHoraCurta(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 16);
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PainelCoreModal({
  aberto,
  projetoCore,
  aoFechar,
  aoAbrirDespacho,
  aoAbrirProjeto,
  aoNotificar,
  aoAtualizar,
}: Props) {
  const [aba, setAba] = useState<AbaPainelCore>('resumo');
  const [dados, setDados] = useState<PainelCoreConsolidado | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [processandoKey, setProcessandoKey] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const res = await buscarPainelCoreApi(projetoCore.slug);
      setDados(res);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setCarregando(false);
    }
  }, [projetoCore.slug]);

  useEffect(() => {
    if (!aberto) return;
    carregar();
  }, [aberto, carregar]);

  if (!aberto) return null;

  async function decidirApr(
    projetoSlug: string,
    aprId: string,
    decisao: 'aprovada' | 'rejeitada' | 'ajustar',
  ) {
    const key = `${projetoSlug}:${aprId}`;
    setProcessandoKey(key);
    try {
      await responderAprovacaoApi(projetoSlug, aprId, decisao, `Decidido via Painel Core (${projetoCore.nome})`);
      aoNotificar?.(`APR ${aprId} (${projetoSlug}) marcada como ${decisao}.`);
      await carregar();
      aoAtualizar?.();
    } catch (e) {
      aoNotificar?.(`Erro ao responder APR ${aprId}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setProcessandoKey(null);
    }
  }

  async function sincronizarSatelite(slug: string) {
    const key = `sync:${slug}`;
    setProcessandoKey(key);
    try {
      const res = await confirmarSyncSateliteCoreApi(slug, 'todos');
      aoNotificar?.(`Sync confirmado em ${slug} (${res.versao}).`);
      await carregar();
      aoAtualizar?.();
    } catch (e) {
      aoNotificar?.(`Erro ao sincronizar ${slug}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setProcessandoKey(null);
    }
  }

  const totais = dados?.totais;
  const qtdAprs = dados?.aprsPendentes.length ?? 0;
  const qtdProps = dados?.propagacoes.length ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Painel Core Consolidado — ${projetoCore.nome}`}
    >
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl border border-v-accent bg-v-surface shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-v-subtle bg-v-card/85 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-v-accent text-sm">◆</span>
            <div className="min-w-0">
              <h2 className="font-serif-vitral text-sm tracking-wider text-v-accent truncate">
                Painel Core Consolidado — {projetoCore.nome}
              </h2>
              <p className="text-[11px] text-v-dim truncate">
                Visão executiva estrela: APRs, FinOps e rastreio de regras sob isolamento estrito entre satélites
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={carregar}
              disabled={carregando}
              className="vitral-focus px-2.5 py-1 rounded border border-v-subtle bg-v-elev text-xs text-v-muted hover:text-v-ivory disabled:opacity-50"
            >
              {carregando ? '...' : '↻ Atualizar'}
            </button>
            <button
              type="button"
              onClick={aoAbrirDespacho}
              className="vitral-focus px-2.5 py-1 rounded border border-v-accent bg-v-accent/15 text-xs text-v-accent hover:bg-v-accent/25 font-medium"
            >
              ⚡ Novo Despacho
            </button>
            <button
              type="button"
              onClick={aoFechar}
              className="vitral-focus px-2.5 py-1 rounded border border-v-subtle text-xs text-v-muted hover:text-v-ivory"
            >
              Fechar
            </button>
          </div>
        </div>

        <div className="px-5 pt-2.5 border-b border-v-subtle bg-v-bg/40 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAba('resumo')}
            className={`vitral-focus px-3 py-1.5 rounded-t-lg border-b-2 text-xs transition-colors ${
              aba === 'resumo'
                ? 'border-v-accent text-v-accent font-medium bg-v-elev/60'
                : 'border-transparent text-v-muted hover:text-v-ivory'
            }`}
          >
            Resumo & FinOps
          </button>
          <button
            type="button"
            onClick={() => setAba('aprs')}
            className={`vitral-focus inline-flex items-center gap-1.5 px-3 py-1.5 rounded-t-lg border-b-2 text-xs transition-colors ${
              aba === 'aprs'
                ? 'border-v-accent text-v-accent font-medium bg-v-elev/60'
                : 'border-transparent text-v-muted hover:text-v-ivory'
            }`}
          >
            <span>APRs Globais</span>
            <span
              className={`font-mono-vitral text-[10px] px-1.5 py-0.2 rounded-full ${
                qtdAprs > 0 ? 'bg-v-crimson text-v-ivory' : 'bg-v-card text-v-dim'
              }`}
            >
              {qtdAprs}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setAba('propagacoes')}
            className={`vitral-focus inline-flex items-center gap-1.5 px-3 py-1.5 rounded-t-lg border-b-2 text-xs transition-colors ${
              aba === 'propagacoes'
                ? 'border-v-accent text-v-accent font-medium bg-v-elev/60'
                : 'border-transparent text-v-muted hover:text-v-ivory'
            }`}
          >
            <span>Propagações & Sync</span>
            <span className="font-mono-vitral text-[10px] px-1.5 py-0.2 rounded-full bg-v-card text-v-muted">
              {qtdProps}
            </span>
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          {erro && (
            <div className="rounded-lg border border-v-err/70 bg-v-err/10 px-3.5 py-2.5 text-xs text-v-err">
              {erro}
            </div>
          )}

          {!dados && carregando ? (
            <div className="py-12 text-center text-xs text-v-dim">Consolidando métricas do Core...</div>
          ) : null}

          {dados && aba === 'resumo' && totais && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-v-subtle bg-v-card/75 p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-v-dim font-mono-vitral">
                    Custo Global USD
                  </div>
                  <div className="font-serif-vitral text-2xl text-v-accent mt-1">
                    {formatarUsd(totais.custoTotalUsd)}
                  </div>
                  <div className="text-[11px] text-v-muted mt-0.5 font-mono-vitral">
                    {totais.totalProjetos} projeto(s) · {totais.totalRunning} ativo(s)
                  </div>
                </div>

                <div className="rounded-xl border border-v-subtle bg-v-card/75 p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-v-dim font-mono-vitral">
                    Economia Cache
                  </div>
                  <div className="font-serif-vitral text-2xl text-v-ok mt-1">
                    {formatarUsd(totais.economiaCacheTotalUsd)}
                  </div>
                  <div className="text-[11px] text-v-muted mt-0.5 font-mono-vitral">
                    hit médio {totais.taxaCacheMediaPct}%
                  </div>
                </div>

                <div className="rounded-xl border border-v-subtle bg-v-card/75 p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-v-dim font-mono-vitral">
                    APRs Pendentes
                  </div>
                  <div
                    className={`font-serif-vitral text-2xl mt-1 ${
                      totais.totalAprsPendentes > 0 ? 'text-v-err' : 'text-v-ivory'
                    }`}
                  >
                    {totais.totalAprsPendentes}
                  </div>
                  <div className="text-[11px] text-v-muted mt-0.5 font-mono-vitral">
                    {totais.totalOrdensAtivas} ORD ativas
                  </div>
                </div>

                <div className="rounded-xl border border-v-subtle bg-v-card/75 p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-v-dim font-mono-vitral">
                    Projetos em Sync
                  </div>
                  <div className="font-serif-vitral text-2xl text-v-ivory mt-1">
                    {totais.projetosEmSync}/{totais.totalProjetos}
                  </div>
                  <div className="text-[11px] text-v-muted mt-0.5 font-mono-vitral">
                    {totais.totalSatelites} satélite(s) sob Core
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-v-subtle bg-v-card/60 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-v-subtle flex items-center justify-between">
                  <span className="text-xs font-medium text-v-ivory">Projetos do Ecossistema</span>
                  <span className="font-mono-vitral text-[10px] text-v-dim">
                    atualizado {formatarDataHoraCurta(dados.geradoEm)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-v-bg/60 text-[10px] uppercase tracking-wider text-v-dim font-mono-vitral">
                      <tr>
                        <th className="px-4 py-2">Projeto</th>
                        <th className="px-3 py-2">Papel</th>
                        <th className="px-3 py-2">Ativos</th>
                        <th className="px-3 py-2">ORD</th>
                        <th className="px-3 py-2">APR</th>
                        <th className="px-3 py-2">Regra / Sync</th>
                        <th className="px-3 py-2">Cache</th>
                        <th className="px-3 py-2">Custo</th>
                        <th className="px-4 py-2 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-v-subtle/70">
                      {dados.porProjeto.map(proj => (
                        <tr key={proj.slug} className="hover:bg-v-elev/40 transition-colors">
                          <td className="px-4 py-2.5 font-medium text-v-ivory">
                            <span className="inline-flex items-center gap-1.5">
                              {proj.ehCore && <span className="text-v-accent">◆</span>}
                              <span>{proj.nome}</span>
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono-vitral text-[11px]">
                            {proj.ehCore ? (
                              <span className="px-1.5 py-0.5 rounded bg-v-accent/15 border border-v-accent/60 text-v-accent">
                                CORE
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-v-bg border border-v-subtle text-v-muted">
                                Satélite
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono-vitral">
                            <span className={proj.runningCount > 0 ? 'text-v-ok' : 'text-v-muted'}>
                              {proj.runningCount}/{proj.totalNos}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono-vitral text-v-muted">{proj.ordensAtivas}</td>
                          <td className="px-3 py-2.5 font-mono-vitral">
                            <span className={proj.pendentesApr > 0 ? 'text-v-err font-semibold' : 'text-v-dim'}>
                              {proj.pendentesApr}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono-vitral">
                            <span className="text-v-accent">{proj.ultimaVersaoRegras}</span>{' '}
                            {proj.nosDesatualizados === 0 ? (
                              <span className="text-v-ok text-[10px]">✓ em dia</span>
                            ) : (
                              <span className="text-v-warn text-[10px]">({proj.nosDesatualizados} pend.)</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono-vitral text-v-ok">{proj.taxaCachePct}%</td>
                          <td className="px-3 py-2.5 font-mono-vitral text-v-ivory">
                            {formatarUsd(proj.custoEstimadoUsd)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                aoFechar();
                                aoAbrirProjeto(proj.slug);
                              }}
                              className="vitral-focus px-2 py-1 rounded border border-v-accent-dim bg-v-elev hover:border-v-accent text-[11px] text-v-accent"
                            >
                              Abrir →
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {dados && aba === 'aprs' && (
            <div className="space-y-3">
              {dados.aprsPendentes.length === 0 ? (
                <div className="rounded-xl border border-v-subtle bg-v-card/50 p-8 text-center text-xs text-v-dim">
                  Nenhuma aprovação humana (APR) pendente em todo o ecossistema.
                </div>
              ) : (
                dados.aprsPendentes.map(item => {
                  const key = `${item.projetoSlug}:${item.apr.id}`;
                  const ocupado = processandoKey === key;
                  return (
                    <div
                      key={key}
                      className="rounded-xl border border-v-crimson/60 bg-v-card/75 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-vitral">
                          <span className="px-1.5 py-0.5 rounded bg-v-elev border border-v-accent-dim text-v-accent">
                            {item.projetoNome}
                          </span>
                          <span className="text-v-ivory font-semibold">{item.apr.id}</span>
                          <span className="px-1.5 py-0.5 rounded bg-v-blood/60 border border-v-crimson text-v-err">
                            {item.apr.tipo}
                          </span>
                          <span className="text-v-dim">
                            de {item.apr.timeId} · {formatarDataHoraCurta(item.apr.criadaEm)}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-v-ivory">{item.apr.titulo}</div>
                        {item.apr.recomendacao && (
                          <div className="text-xs text-v-muted">
                            <span className="text-v-accent">Recomendação:</span> {item.apr.recomendacao}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() => decidirApr(item.projetoSlug, item.apr.id, 'aprovada')}
                          className="vitral-focus px-2.5 py-1.5 rounded border border-v-ok/70 bg-v-ok/15 hover:bg-v-ok/25 text-xs text-v-ok font-medium disabled:opacity-50"
                        >
                          Aprovar
                        </button>
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() => decidirApr(item.projetoSlug, item.apr.id, 'ajustar')}
                          className="vitral-focus px-2.5 py-1.5 rounded border border-v-accent-dim bg-v-elev hover:border-v-accent text-xs text-v-accent disabled:opacity-50"
                        >
                          Ajustar
                        </button>
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() => decidirApr(item.projetoSlug, item.apr.id, 'rejeitada')}
                          className="vitral-focus px-2.5 py-1.5 rounded border border-v-crimson bg-v-blood/60 hover:bg-v-blood text-xs text-v-err disabled:opacity-50"
                        >
                          Rejeitar
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {dados && aba === 'propagacoes' && (
            <div className="space-y-3">
              {dados.propagacoes.length === 0 ? (
                <div className="rounded-xl border border-v-subtle bg-v-card/50 p-8 text-center space-y-2">
                  <div className="text-xs text-v-dim">
                    Nenhuma propagação registrada pelo Core até o momento.
                  </div>
                  <button
                    type="button"
                    onClick={aoAbrirDespacho}
                    className="vitral-focus px-3 py-1.5 rounded-lg border border-v-accent bg-v-accent/15 text-xs text-v-accent font-medium"
                  >
                    ⚡ Fazer primeiro despacho
                  </button>
                </div>
              ) : (
                dados.propagacoes.map(prop => {
                  const todosEmDia = prop.destinosSincronizados === prop.totalDestinos;
                  return (
                    <div
                      key={prop.id}
                      className="rounded-xl border border-v-subtle bg-v-card/75 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-mono-vitral text-xs font-semibold text-v-accent">{prop.id}</span>
                          <span
                            className={`font-mono-vitral text-[10px] px-1.5 py-0.5 rounded border ${
                              prop.publicarRegra
                                ? 'border-v-accent/60 bg-v-accent/15 text-v-accent'
                                : 'border-v-subtle bg-v-bg text-v-muted'
                            }`}
                          >
                            {prop.publicarRegra ? 'Regra Global' : 'Diretriz'}
                          </span>
                          <span className="text-xs text-v-dim font-mono-vitral">
                            {formatarDataHoraCurta(prop.criadaEm)}
                          </span>
                        </div>
                        <span
                          className={`font-mono-vitral text-[11px] px-2 py-0.5 rounded border ${
                            todosEmDia
                              ? 'border-v-ok/60 bg-v-ok/10 text-v-ok'
                              : 'border-v-accent-dim bg-v-elev text-v-accent'
                          }`}
                        >
                          {prop.destinosSincronizados}/{prop.totalDestinos} em dia
                        </span>
                      </div>

                      <div className="text-sm text-v-ivory">{prop.assunto}</div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {prop.entregas.map(ent => {
                          const syncKey = `sync:${ent.slug}`;
                          return (
                            <div
                              key={`${prop.id}-${ent.slug}`}
                              className="rounded-lg border border-v-subtle bg-v-bg/65 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-v-ivory truncate">{ent.nome}</div>
                                <div className="font-mono-vitral text-[10px] text-v-dim">
                                  {ent.mensagemId} · alvo {ent.versaoAlvo ?? ent.versaoAtual} · nós{' '}
                                  {ent.nosSincronizados}/{ent.totalNosFixos}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {ent.sincronizado ? (
                                  <span className="font-mono-vitral text-[11px] text-v-ok">✓ Em dia</span>
                                ) : (
                                  <>
                                    <span className="font-mono-vitral text-[11px] text-v-accent">
                                      ⚠ Pendente sync
                                    </span>
                                    <button
                                      type="button"
                                      disabled={processandoKey === syncKey}
                                      onClick={() => sincronizarSatelite(ent.slug)}
                                      className="vitral-focus px-2 py-1 rounded border border-v-accent-dim bg-v-elev hover:border-v-accent text-[10px] text-v-accent disabled:opacity-50"
                                    >
                                      {processandoKey === syncKey ? '...' : 'Confirmar Sync'}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
