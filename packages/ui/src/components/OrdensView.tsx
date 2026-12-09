import { useEffect, useState } from 'react';
import { buscarDetalheOrdemApi, resolverCaminhoApi } from '../api';
import type { DetalheOrdem, EvidenciaItem, FavoritoProjeto, Ordem } from '../types';
import { MarkdownViewer } from './MarkdownViewer';

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  rascunho: { label: 'Rascunho', cls: 'text-[#bfb3a4] border-[#463a35] bg-[#29211f]' },
  despachada: { label: 'Despachada', cls: 'text-[#7d9cc8] border-[#7d9cc8]/50 bg-[#7d9cc8]/10' },
  aceita: { label: 'Aceita', cls: 'text-[#7d9cc8] border-[#7d9cc8]/50 bg-[#7d9cc8]/10' },
  em_andamento: { label: 'Em andamento', cls: 'text-[#7be08a] border-[#7be08a]/50 bg-[#7be08a]/10' },
  em_revisao: { label: 'Em revisão', cls: 'text-[#e2ba5d] border-[#8a642c] bg-[#e2ba5d]/10' },
  bloqueada: { label: 'Bloqueada', cls: 'text-[#f08a96] border-[#961b26] bg-[#470b12]/70' },
  concluida: { label: 'Concluída', cls: 'text-[#bfb3a4] border-[#463a35] bg-[#29211f]' },
  cancelada: { label: 'Cancelada', cls: 'text-[#9e9183] border-[#463a35] bg-[#110d0e]' },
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
        <div className="p-3 rounded-lg border border-[#961b26] bg-[#470b12]/45 text-xs text-[#f2e7ce]">
          <strong className="text-[#f08a96]">Colisão de Repositório: </strong>
          {colisoes.map(c => `${c.id} sobrepõe ${c.colisaoCom}`).join(' · ')}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#110d0e] border border-white/[0.08] rounded-lg p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {['todas', 'despachada', 'em_andamento', 'bloqueada', 'em_revisao', 'concluida'].map(st => (
            <button
              key={st}
              type="button"
              onClick={() => setFiltro(st)}
              className={`vitral-focus px-2.5 py-1 rounded text-xs border ${
                filtro === st
                  ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                  : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4] hover:text-[#f2e7ce]'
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
            className="vitral-focus bg-[#1c1616] border border-[#463a35] rounded px-3 py-1.5 text-xs text-[#f2e7ce] flex-1 sm:w-56"
          />
          <div className="inline-flex rounded border border-[#463a35] bg-[#1c1616] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setModo('tabela')}
              className={`vitral-focus px-2.5 py-1 rounded text-xs ${
                modo === 'tabela' ? 'bg-[#29211f] text-[#e2ba5d]' : 'text-[#9e9183]'
              }`}
            >
              Tabela
            </button>
            <button
              type="button"
              onClick={() => setModo('kanban')}
              className={`vitral-focus px-2.5 py-1 rounded text-xs ${
                modo === 'kanban' ? 'bg-[#29211f] text-[#e2ba5d]' : 'text-[#9e9183]'
              }`}
            >
              Kanban
            </button>
          </div>
        </div>
      </div>

      {filtradas.length === 0 ? (
        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-8 text-center text-xs text-[#bfb3a4]">
          Nenhuma ordem encontrada. Despache pelo Orquestrador ou com <code className="font-mono-vitral text-[#e2ba5d]">vitral ordem despachar --titulo "..."</code>.
        </div>
      ) : modo === 'tabela' ? (
        <div className="bg-[#110d0e] border border-white/[0.08] rounded-lg overflow-hidden">
          <div className="overflow-x-auto vitral-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#1c1616] text-[#9e9183] uppercase">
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
                      className="cursor-pointer hover:bg-[#1c1616] transition-colors"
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
                                  ? 'text-[#e2ba5d]'
                                  : 'text-[#7d7166] hover:text-[#e2ba5d]'
                              }`}
                            >
                              {favoritosIds?.has(`ord:${o.id}`) ? '★' : '☆'}
                            </button>
                          )}
                          <span className="font-mono-vitral text-[#e2ba5d] font-medium">{o.id}</span>
                          {o.referenciaBoard && (
                            <span className="font-mono-vitral text-[11px] px-1.5 py-0.5 rounded bg-[#29211f] border border-[#463a35] text-[#bfb3a4]">
                              {o.referenciaBoard}
                            </span>
                          )}
                        </div>
                        <div className="text-[#f2e7ce] mt-0.5 max-w-[260px]">{o.titulo}</div>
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
                                i + 1 <= o.etapa ? 'bg-[#e2ba5d]' : 'bg-[#29211f] border border-[#463a35]'
                              }`}
                            />
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="text-[#f2e7ce]">{o.timeId}</div>
                        <div className="font-mono-vitral text-[#9e9183]">comp: {o.complexidade}</div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="font-mono-vitral text-[#f2e7ce]">{o.repositorios.join(', ') || '-'}</div>
                        <div className="font-mono-vitral text-[#9e9183] mt-0.5">{o.branch}</div>
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="font-mono-vitral text-[#7be08a]">{o.testes}</div>
                        <div className="font-mono-vitral text-[#9e9183] mt-0.5">PR: {o.pr}</div>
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
              <div key={col} className="bg-[#110d0e] border border-white/[0.08] rounded-lg p-3 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
                  <span className={`px-2 py-0.5 rounded border text-xs ${st.cls}`}>{st.label}</span>
                  <span className="font-mono-vitral text-xs text-[#9e9183]">{itens.length}</span>
                </div>
                <div className="space-y-2">
                  {itens.map(o => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setDrawerOrderId(o.id)}
                      className="vitral-focus w-full text-left bg-[#1c1616] hover:border-[#8a642c] border border-[#463a35] rounded-md p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between font-mono-vitral text-xs">
                        <span className="text-[#e2ba5d]">{o.id}</span>
                        <span className="text-[#9e9183]">{o.referenciaBoard || o.timeId}</span>
                      </div>
                      <div className="text-xs font-medium text-[#f2e7ce]">{o.titulo}</div>
                      <div className="font-mono-vitral text-xs text-[#9e9183] truncate">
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
          <aside className="v-drawer-in fixed top-0 right-0 bottom-0 z-40 w-full max-w-2xl bg-[#110d0e] border-l border-[#8a642c] shadow-2xl flex flex-col">
            <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#1c1616] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-vitral text-sm text-[#e2ba5d] font-semibold">{ordemDrawer.id}</span>
                  {ordemDrawer.referenciaBoard && (
                    <span className="font-mono-vitral text-xs px-2 py-0.5 rounded bg-[#29211f] border border-[#463a35] text-[#f2e7ce]">
                      {ordemDrawer.referenciaBoard}
                    </span>
                  )}
                  <span className="font-mono-vitral text-xs text-[#9e9183]">
                    {ordemDrawer.timeId} · comp: {ordemDrawer.complexidade}
                  </span>
                </div>
                <h3 className="font-serif-vitral text-base text-[#f2e7ce] mt-1">{ordemDrawer.titulo}</h3>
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
                        ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                        : 'border-[#463a35] text-[#bfb3a4]'
                    }`}
                  >
                    {favoritosIds?.has(`ord:${ordemDrawer.id}`) ? '★' : '☆'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOrderId(null)}
                  className="vitral-focus px-2.5 py-1 rounded border border-[#463a35] hover:border-[#8a642c] text-xs text-[#bfb3a4]"
                >
                  Fechar
                </button>
              </div>
            </div>

            <div className="px-5 pt-2.5 pb-2 border-b border-white/[0.08] bg-[#110d0e] flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setAbaDrawer('especificacao')}
                className={`vitral-focus px-3 py-1.5 rounded border ${
                  abaDrawer === 'especificacao'
                    ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                    : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4]'
                }`}
              >
                Especificação
              </button>
              <button
                type="button"
                onClick={() => setAbaDrawer('evidencias')}
                className={`vitral-focus px-3 py-1.5 rounded border ${
                  abaDrawer === 'evidencias'
                    ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                    : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4]'
                }`}
              >
                Evidências ({detalheOrdem?.evidenciasRelacionadas.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setAbaDrawer('historico')}
                className={`vitral-focus px-3 py-1.5 rounded border ${
                  abaDrawer === 'historico'
                    ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                    : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4]'
                }`}
              >
                Metadados &amp; Histórico
              </button>
            </div>

            <div className="flex-1 overflow-y-auto vitral-scroll p-5 space-y-4">
              {abaDrawer === 'especificacao' ? (
                carregandoDetalhe ? (
                  <div className="text-xs text-[#9e9183]">Carregando especificação completa...</div>
                ) : detalheOrdem?.conteudo ? (
                  <MarkdownViewer conteudo={detalheOrdem.conteudo} />
                ) : (
                  <div className="space-y-3">
                    <div className="text-xs text-[#9e9183] uppercase tracking-wider">Escopo / Nota de Status</div>
                    <p className="text-xs text-[#f2e7ce] bg-[#1c1616] border border-[#463a35] rounded p-3">
                      {ordemDrawer.escopo || ordemDrawer.notaStatus || 'Sem arquivo Markdown detalhado para esta ordem.'}
                    </p>
                  </div>
                )
              ) : abaDrawer === 'evidencias' ? (
                (detalheOrdem?.evidenciasRelacionadas.length ?? 0) === 0 ? (
                  <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-6 text-center text-xs text-[#bfb3a4]">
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
                        className="vitral-focus bg-[#1c1616] border border-white/[0.08] hover:border-[#8a642c] rounded-lg overflow-hidden text-left"
                      >
                        <div className="bg-[#080607] p-2">
                          <img src={urlImg(ev.arquivo)} alt={ev.titulo} className="w-full h-36 object-contain" />
                        </div>
                        <div className="p-2.5 text-xs">
                          <div className="font-medium text-[#f2e7ce] truncate">{ev.titulo}</div>
                          <div className="font-mono-vitral text-[11px] text-[#9e9183] truncate">{ev.arquivo}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <>
                  <div>
                    <div className="text-xs text-[#9e9183] uppercase tracking-wider mb-1">Resumo / Escopo</div>
                    <p className="text-xs text-[#f2e7ce] bg-[#1c1616] border border-[#463a35] rounded p-3">
                      {ordemDrawer.escopo || ordemDrawer.notaStatus || '-'}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="bg-[#1c1616] border border-[#463a35] rounded p-2.5">
                      <div className="text-[#9e9183]">Repositórios</div>
                      <div className="font-mono-vitral text-[#f2e7ce] mt-0.5">
                        {ordemDrawer.repositorios.join(', ') || '-'}
                      </div>
                      <div className="text-[#9e9183] mt-2">Worktree</div>
                      <div className="font-mono-vitral text-[#bfb3a4] mt-0.5 break-all">{ordemDrawer.worktree}</div>
                    </div>
                    <div className="bg-[#1c1616] border border-[#463a35] rounded p-2.5">
                      <div className="text-[#9e9183]">Branch &amp; PR</div>
                      <div className="font-mono-vitral text-[#e2ba5d] mt-0.5">{ordemDrawer.branch}</div>
                      <div className="font-mono-vitral text-[#9e9183]">PR: {ordemDrawer.pr}</div>
                      <div className="text-[#9e9183] mt-2">Testes</div>
                      <div className="font-mono-vitral text-[#7be08a]">{ordemDrawer.testes}</div>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#9e9183] uppercase tracking-wider mb-2">Histórico</div>
                    {ordemDrawer.historico.length > 0 ? (
                      <ul className="space-y-1.5 border-l-2 border-[#463a35] pl-3">
                        {ordemDrawer.historico.map((h, i) => (
                          <li key={i} className="text-xs text-[#bfb3a4]">
                            {h}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#9e9183]">Atualizada em {ordemDrawer.atualizadaEm}</p>
                    )}
                  </div>
                </>
              )}
            </div>
            <div className="px-5 py-3 border-t border-white/[0.08] bg-[#1c1616] flex items-center justify-between gap-2">
              <code className="font-mono-vitral text-xs text-[#9e9183]">
                vitral ordem listar --projeto {slugProjeto}
              </code>
              <button
                type="button"
                onClick={() => {
                  const cmd = `vitral ordem listar --projeto ${slugProjeto}`;
                  navigator.clipboard?.writeText(cmd).catch(() => {});
                  aoNotificar(`Copiado: ${cmd}`);
                }}
                className="vitral-focus px-3 py-1.5 rounded border border-[#8a642c] bg-[#29211f] text-xs text-[#e2ba5d]"
              >
                Copiar CLI
              </button>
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
            className="w-full max-w-4xl bg-[#110d0e] border border-[#8a642c] rounded-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] bg-[#1c1616]">
              <div>
                <div className="font-serif-vitral text-sm text-[#e2ba5d]">{evidenciaZoom.titulo}</div>
                <div className="font-mono-vitral text-xs text-[#9e9183]">{evidenciaZoom.arquivo}</div>
              </div>
              <button
                type="button"
                onClick={() => setEvidenciaZoom(null)}
                className="vitral-focus px-2.5 py-1 rounded border border-[#8a642c] bg-[#29211f] text-xs text-[#e2ba5d]"
              >
                Fechar
              </button>
            </div>
            <div className="p-4 bg-[#080607] flex items-center justify-center max-h-[75vh]">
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
