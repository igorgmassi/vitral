import { useEffect, useState } from 'react';
import { buscarDetalheOrdemApi, obterContextPackApi, resolverCaminhoApi } from '../api';
import type { DetalheOrdem, EvidenciaItem, FavoritoProjeto, Ordem } from '../types';
import { MarkdownViewer } from './MarkdownViewer';

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  rascunho: { label: 'Rascunho', cls: 'text-v-muted border-v-border bg-v-elev' },
  despachada: { label: 'Despachada', cls: 'text-v-info border-v-info/50 bg-v-info/10' },
  aceita: { label: 'Aceita', cls: 'text-v-info border-v-info/50 bg-v-info/10' },
  em_andamento: { label: 'Em andamento', cls: 'text-v-ok border-v-ok/50 bg-v-ok/10' },
  em_revisao: { label: 'Em revisão', cls: 'text-v-accent border-v-accent-dim bg-v-accent/10' },
  bloqueada: { label: 'Bloqueada', cls: 'text-v-err border-v-crimson bg-v-blood/70' },
  concluida: { label: 'Concluída', cls: 'text-v-muted border-v-border bg-v-elev' },
  cancelada: { label: 'Cancelada', cls: 'text-v-dim border-v-border bg-v-surface' },
};

const ETAPAS = ['Escopo', 'Worktree', 'Testes', 'Revisão', 'Integração'];

interface Props {
  slugProjeto: string;
  ordens: Ordem[];
  ordemInicialId?: string | null;
  favoritosIds?: Set<string>;
  aoAlternarFavorito?: (item: Omit<FavoritoProjeto, 'criadoEm'>) => void;
  aoNotificar: (msg: string) => void;
}

export function OrdensView({
  slugProjeto,
  ordens,
  ordemInicialId,
  favoritosIds,
  aoAlternarFavorito,
  aoNotificar,
}: Props) {
  const [filtro, setFiltro] = useState<string>('todas');
  const [busca, setBusca] = useState<string>('');
  const [modo, setModo] = useState<'tabela' | 'kanban'>('tabela');
  const [drawerOrderId, setDrawerOrderId] = useState<string | null>(null);
  const [abaDrawer, setAbaDrawer] = useState<'especificacao' | 'evidencias' | 'historico'>('especificacao');
  const [detalheOrdem, setDetalheOrdem] = useState<DetalheOrdem | null>(null);
  const [carregandoDetalhe, setCarregandoDetalhe] = useState<boolean>(false);
  const [evidenciaZoom, setEvidenciaZoom] = useState<EvidenciaItem | null>(null);

  useEffect(() => {
    if (ordemInicialId) {
      setDrawerOrderId(ordemInicialId);
    }
  }, [ordemInicialId]);

  useEffect(() => {
    if (!drawerOrderId) {
      setDetalheOrdem(null);
      setEvidenciaZoom(null);
      return;
    }
    let ativo = true;
    setAbaDrawer('especificacao');
    setEvidenciaZoom(null);
    setCarregandoDetalhe(true);
    buscarDetalheOrdemApi(slugProjeto, drawerOrderId)
      .then(res => {
        if (ativo) setDetalheOrdem(res);
      })
      .catch(() => {
        if (ativo) setDetalheOrdem(null);
      })
      .finally(() => {
        if (ativo) setCarregandoDetalhe(false);
      });
    return () => {
      ativo = false;
    };
  }, [slugProjeto, drawerOrderId]);

  const urlImg = (arquivo: string) =>
    resolverCaminhoApi(`api/evidencia?projeto=${encodeURIComponent(slugProjeto)}&arquivo=${encodeURIComponent(arquivo)}`);

  const filtradas = ordens
    .filter(o => {
      if (filtro !== 'todas' && o.status !== filtro) return false;
      if (busca.trim()) {
        const q = busca.toLowerCase();
        return (
          o.id.toLowerCase().includes(q) ||
          o.titulo.toLowerCase().includes(q) ||
          (o.referenciaBoard ?? '').toLowerCase().includes(q) ||
          o.repositorios.join(',').toLowerCase().includes(q) ||
          o.branch.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      const ativoA = a.status !== 'concluida' && a.status !== 'cancelada' ? 1 : 0;
      const ativoB = b.status !== 'concluida' && b.status !== 'cancelada' ? 1 : 0;
      if (ativoA !== ativoB) return ativoB - ativoA;
      return b.atualizadaEm.localeCompare(a.atualizadaEm) || b.id.localeCompare(a.id);
    });

  const colisoes = ordens.filter(o => o.colisaoCom && !o.colisaoMitigada);
  const ordemDrawer = ordens.find(o => o.id === drawerOrderId) ?? null;

  return (
    <section className="space-y-4">
      {colisoes.length > 0 && (
        <div className="p-3 rounded-lg border border-v-crimson bg-v-blood/45 text-xs text-v-ivory">
          <strong className="text-v-err">Colisão de Repositório: </strong>
          {colisoes.map(c => `${c.id} sobrepõe ${c.colisaoCom}`).join(' · ')}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 bg-v-surface border border-v-subtle rounded-lg p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {['todas', 'despachada', 'em_andamento', 'bloqueada', 'em_revisao', 'concluida'].map(st => (
            <button
              key={st}
              type="button"
              onClick={() => setFiltro(st)}
              className={`vitral-focus px-2.5 py-1 rounded text-xs border ${
                filtro === st
                  ? 'border-v-accent-dim bg-v-elev text-v-accent'
                  : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
              }`}
            >
              {st === 'todas' ? 'Todas' : STATUS_STYLE[st]?.label ?? st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <input
            type="search"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar ORD, repo, branch..."
            className="vitral-focus bg-v-card border border-v-border rounded px-3 py-1.5 text-xs text-v-ivory flex-1 sm:w-56"
          />
          <div className="inline-flex rounded border border-v-border bg-v-card p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setModo('tabela')}
              className={`vitral-focus px-2.5 py-1 rounded text-xs ${
                modo === 'tabela' ? 'bg-v-elev text-v-accent' : 'text-v-dim'
              }`}
            >
              Tabela
            </button>
            <button
              type="button"
              onClick={() => setModo('kanban')}
              className={`vitral-focus px-2.5 py-1 rounded text-xs ${
                modo === 'kanban' ? 'bg-v-elev text-v-accent' : 'text-v-dim'
              }`}
            >
              Kanban
            </button>
          </div>
        </div>
      </div>

      {filtradas.length === 0 ? (
        <div className="bg-v-card border border-v-subtle rounded-lg p-8 text-center text-xs text-v-muted">
          Nenhuma ordem encontrada. Despache pelo Orquestrador ou com <code className="font-mono-vitral text-v-accent">vitral ordem despachar --titulo "..."</code>.
        </div>
      ) : modo === 'tabela' ? (
        <div className="bg-v-surface border border-v-subtle rounded-lg overflow-hidden">
          <div className="overflow-x-auto vitral-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-v-subtle bg-v-card text-v-dim uppercase">
                  <th className="py-2.5 px-3 font-medium">Ordem</th>
                  <th className="py-2.5 px-3 font-medium">Status &amp; Etapas</th>
                  <th className="py-2.5 px-3 font-medium">Time</th>
                  <th className="py-2.5 px-3 font-medium">Repositórios &amp; Branch</th>
                  <th className="py-2.5 px-3 font-medium">Testes &amp; PR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filtradas.map(o => {
                  const st = STATUS_STYLE[o.status] ?? STATUS_STYLE.despachada;
                  return (
                    <tr
                      key={o.id}
                      onClick={() => setDrawerOrderId(o.id)}
                      className="cursor-pointer hover:bg-v-card transition-colors"
                    >
                      <td className="py-3 px-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {aoAlternarFavorito && (
                            <button
                              type="button"
                              title={favoritosIds?.has(`ord:${o.id}`) ? 'Remover favorito' : 'Favoritar ordem'}
                              onClick={e => {
                                e.stopPropagation();
                                aoAlternarFavorito({
                                  id: `ord:${o.id}`,
                                  tipo: 'ordem',
                                  titulo: `${o.id} — ${o.titulo}`,
                                  subtitulo: o.referenciaBoard || o.timeId,
                                  alvo: o.id,
                                });
                              }}
                              className={`vitral-focus text-sm leading-none ${
                                favoritosIds?.has(`ord:${o.id}`)
                                  ? 'text-v-accent'
                                  : 'text-v-dim hover:text-v-accent'
                              }`}
                            >
                              {favoritosIds?.has(`ord:${o.id}`) ? '★' : '☆'}
                            </button>
                          )}
                          <span className="font-mono-vitral text-v-accent font-medium">{o.id}</span>
                          {o.referenciaBoard && (
                            <span className="font-mono-vitral text-[11px] px-1.5 py-0.5 rounded bg-v-elev border border-v-border text-v-muted">
                              {o.referenciaBoard}
                            </span>
                          )}
                        </div>
                        <div className="text-v-ivory mt-0.5 max-w-[260px]">{o.titulo}</div>
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap space-y-1.5">
                        <span className={`inline-block px-2 py-0.5 rounded border text-xs ${st.cls}`}>
                          {st.label}
                        </span>
                        <div className="flex items-center gap-1">
                          {ETAPAS.map((et, i) => (
                            <span
                              key={et}
                              title={et}
                              className={`h-1.5 w-4 rounded-sm ${
                                i + 1 <= o.etapa ? 'bg-v-accent' : 'bg-v-elev border border-v-border'
                              }`}
                            />
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="text-v-ivory">{o.timeId}</div>
                        <div className="font-mono-vitral text-v-dim">comp: {o.complexidade}</div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="font-mono-vitral text-v-ivory">{o.repositorios.join(', ') || '-'}</div>
                        <div className="font-mono-vitral text-v-dim mt-0.5">{o.branch}</div>
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="font-mono-vitral text-v-ok">{o.testes}</div>
                        <div className="font-mono-vitral text-v-dim mt-0.5">PR: {o.pr}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {['em_andamento', 'bloqueada', 'em_revisao', 'concluida'].map(col => {
            const st = STATUS_STYLE[col] ?? STATUS_STYLE.despachada;
            const itens = filtradas.filter(o => o.status === col || (col === 'em_andamento' && o.status === 'despachada'));
            return (
              <div key={col} className="bg-v-surface border border-v-subtle rounded-lg p-3 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-v-subtle">
                  <span className={`px-2 py-0.5 rounded border text-xs ${st.cls}`}>{st.label}</span>
                  <span className="font-mono-vitral text-xs text-v-dim">{itens.length}</span>
                </div>
                <div className="space-y-2">
                  {itens.map(o => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setDrawerOrderId(o.id)}
                      className="vitral-focus w-full text-left bg-v-card hover:border-v-accent-dim border border-v-border rounded-md p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between font-mono-vitral text-xs">
                        <span className="text-v-accent">{o.id}</span>
                        <span className="text-v-dim">{o.referenciaBoard || o.timeId}</span>
                      </div>
                      <div className="text-xs font-medium text-v-ivory">{o.titulo}</div>
                      <div className="font-mono-vitral text-xs text-v-dim truncate">
                        {o.repositorios.join(', ') || '-'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {ordemDrawer && (
        <>
          <div
            onClick={() => setDrawerOrderId(null)}
            className="fixed inset-0 z-30 bg-black/60 backdrop-blur-[1px]"
          />
          <aside className="v-drawer-in fixed top-0 right-0 bottom-0 z-40 w-full max-w-2xl bg-v-surface border-l border-v-accent-dim shadow-2xl flex flex-col">
            <div className="px-5 py-3.5 border-b border-v-subtle bg-v-card flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-vitral text-sm text-v-accent font-semibold">{ordemDrawer.id}</span>
                  {ordemDrawer.referenciaBoard && (
                    <span className="font-mono-vitral text-xs px-2 py-0.5 rounded bg-v-elev border border-v-border text-v-ivory">
                      {ordemDrawer.referenciaBoard}
                    </span>
                  )}
                  <span className="font-mono-vitral text-xs text-v-dim">
                    {ordemDrawer.timeId} · comp: {ordemDrawer.complexidade}
                  </span>
                </div>
                <h3 className="font-serif-vitral text-base text-v-ivory mt-1">{ordemDrawer.titulo}</h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {aoAlternarFavorito && (
                  <button
                    type="button"
                    onClick={() =>
                      aoAlternarFavorito({
                        id: `ord:${ordemDrawer.id}`,
                        tipo: 'ordem',
                        titulo: `${ordemDrawer.id} — ${ordemDrawer.titulo}`,
                        subtitulo: ordemDrawer.referenciaBoard || ordemDrawer.timeId,
                        alvo: ordemDrawer.id,
                      })
                    }
                    className={`vitral-focus px-2.5 py-1 rounded border text-xs ${
                      favoritosIds?.has(`ord:${ordemDrawer.id}`)
                        ? 'border-v-accent-dim bg-v-elev text-v-accent'
                        : 'border-v-border text-v-muted'
                    }`}
                  >
                    {favoritosIds?.has(`ord:${ordemDrawer.id}`) ? '★' : '☆'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOrderId(null)}
                  className="vitral-focus px-2.5 py-1 rounded border border-v-border hover:border-v-accent-dim text-xs text-v-muted"
                >
                  Fechar
                </button>
              </div>
            </div>

            <div className="px-5 pt-2.5 pb-2 border-b border-v-subtle bg-v-surface flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setAbaDrawer('especificacao')}
                className={`vitral-focus px-3 py-1.5 rounded border ${
                  abaDrawer === 'especificacao'
                    ? 'border-v-accent-dim bg-v-elev text-v-accent'
                    : 'border-v-border bg-v-card text-v-muted'
                }`}
              >
                Especificação
              </button>
              <button
                type="button"
                onClick={() => setAbaDrawer('evidencias')}
                className={`vitral-focus px-3 py-1.5 rounded border ${
                  abaDrawer === 'evidencias'
                    ? 'border-v-accent-dim bg-v-elev text-v-accent'
                    : 'border-v-border bg-v-card text-v-muted'
                }`}
              >
                Evidências ({detalheOrdem?.evidenciasRelacionadas.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setAbaDrawer('historico')}
                className={`vitral-focus px-3 py-1.5 rounded border ${
                  abaDrawer === 'historico'
                    ? 'border-v-accent-dim bg-v-elev text-v-accent'
                    : 'border-v-border bg-v-card text-v-muted'
                }`}
              >
                Metadados &amp; Histórico
              </button>
            </div>

            <div className="flex-1 overflow-y-auto vitral-scroll p-5 space-y-4">
              {abaDrawer === 'especificacao' ? (
                carregandoDetalhe ? (
                  <div className="space-y-2.5" aria-label="Carregando especificação">
                    <div className="h-4 w-1/2 v-skeleton" />
                    <div className="h-3 w-full v-skeleton" />
                    <div className="h-3 w-11/12 v-skeleton" />
                    <div className="h-3 w-3/4 v-skeleton" />
                  </div>
                ) : detalheOrdem?.conteudo ? (
                  <MarkdownViewer conteudo={detalheOrdem.conteudo} />
                ) : (
                  <div className="space-y-3">
                    <div className="text-xs text-v-dim uppercase tracking-wider">Escopo / Nota de Status</div>
                    <p className="text-xs text-v-ivory bg-v-card border border-v-border rounded p-3">
                      {ordemDrawer.escopo || ordemDrawer.notaStatus || 'Sem arquivo Markdown detalhado para esta ordem.'}
                    </p>
                  </div>
                )
              ) : abaDrawer === 'evidencias' ? (
                (detalheOrdem?.evidenciasRelacionadas.length ?? 0) === 0 ? (
                  <div className="bg-v-card border border-v-subtle rounded-lg p-6 text-center text-xs text-v-muted">
                    Nenhuma captura vinculada automaticamente a {ordemDrawer.id}
                    {ordemDrawer.referenciaBoard ? ` (${ordemDrawer.referenciaBoard})` : ''}.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {detalheOrdem!.evidenciasRelacionadas.map(ev => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => setEvidenciaZoom(ev)}
                        className="vitral-focus bg-v-card border border-v-subtle hover:border-v-accent-dim rounded-lg overflow-hidden text-left"
                      >
                        <div className="bg-v-bg p-2">
                          <img src={urlImg(ev.arquivo)} alt={ev.titulo} className="w-full h-36 object-contain" />
                        </div>
                        <div className="p-2.5 text-xs">
                          <div className="font-medium text-v-ivory truncate">{ev.titulo}</div>
                          <div className="font-mono-vitral text-[11px] text-v-dim truncate">{ev.arquivo}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <>
                  <div>
                    <div className="text-xs text-v-dim uppercase tracking-wider mb-1">Resumo / Escopo</div>
                    <p className="text-xs text-v-ivory bg-v-card border border-v-border rounded p-3">
                      {ordemDrawer.escopo || ordemDrawer.notaStatus || '-'}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="bg-v-card border border-v-border rounded p-2.5">
                      <div className="text-v-dim">Repositórios</div>
                      <div className="font-mono-vitral text-v-ivory mt-0.5">
                        {ordemDrawer.repositorios.join(', ') || '-'}
                      </div>
                      <div className="text-v-dim mt-2">Worktree</div>
                      <div className="font-mono-vitral text-v-muted mt-0.5 break-all">{ordemDrawer.worktree}</div>
                    </div>
                    <div className="bg-v-card border border-v-border rounded p-2.5">
                      <div className="text-v-dim">Branch &amp; PR</div>
                      <div className="font-mono-vitral text-v-accent mt-0.5">{ordemDrawer.branch}</div>
                      <div className="font-mono-vitral text-v-dim">PR: {ordemDrawer.pr}</div>
                      <div className="text-v-dim mt-2">Testes</div>
                      <div className="font-mono-vitral text-v-ok">{ordemDrawer.testes}</div>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-v-dim uppercase tracking-wider mb-2">Histórico</div>
                    {ordemDrawer.historico.length > 0 ? (
                      <ul className="space-y-1.5 border-l-2 border-v-border pl-3">
                        {ordemDrawer.historico.map((h, i) => (
                          <li key={i} className="text-xs text-v-muted">
                            {h}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-v-dim">Atualizada em {ordemDrawer.atualizadaEm}</p>
                    )}
                  </div>
                </>
              )}
            </div>
            <div className="px-5 py-3 border-t border-v-subtle bg-v-card flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono-vitral text-xs text-v-dim">
                vitral ordem listar --projeto {slugProjeto}
              </code>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const pack = await obterContextPackApi(slugProjeto, { ordem: ordemDrawer.id });
                      await navigator.clipboard?.writeText(pack.resumoTexto).catch(() => {});
                      aoNotificar(
                        `Context Pack copiado (~${pack.tokensEstimados} tokens · ${pack.documentos.length} docs)`,
                      );
                    } catch (e) {
                      aoNotificar(`Erro ao montar Context Pack: ${e instanceof Error ? e.message : String(e)}`);
                    }
                  }}
                  className="vitral-focus px-3 py-1.5 rounded border border-v-accent-dim bg-v-crimson/80 hover:bg-v-crimson text-xs text-v-ivory font-medium"
                >
                  ⚡ Context Pack
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cmd = `vitral ordem listar --projeto ${slugProjeto}`;
                    navigator.clipboard?.writeText(cmd).catch(() => {});
                    aoNotificar(`Copiado: ${cmd}`);
                  }}
                  className="vitral-focus px-3 py-1.5 rounded border border-v-accent-dim bg-v-elev text-xs text-v-accent"
                >
                  Copiar CLI
                </button>
              </div>
            </div>
          </aside>
        </>
      )}

      {evidenciaZoom && (
        <div
          onClick={() => setEvidenciaZoom(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-4xl bg-v-surface border border-v-accent-dim rounded-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-v-subtle bg-v-card">
              <div>
                <div className="font-serif-vitral text-sm text-v-accent">{evidenciaZoom.titulo}</div>
                <div className="font-mono-vitral text-xs text-v-dim">{evidenciaZoom.arquivo}</div>
              </div>
              <button
                type="button"
                onClick={() => setEvidenciaZoom(null)}
                className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev text-xs text-v-accent"
              >
                Fechar
              </button>
            </div>
            <div className="p-4 bg-v-bg flex items-center justify-center max-h-[75vh]">
              <img
                src={urlImg(evidenciaZoom.arquivo)}
                alt={evidenciaZoom.titulo}
                className="max-w-full max-h-[68vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
