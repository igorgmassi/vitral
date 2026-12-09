import { useCallback, useEffect, useState } from 'react';
import { buscarDiffGitApi, buscarRadarGitApi } from '../api';
import type { FavoritoProjeto, RadarGitProjeto } from '../types';

interface Props {
  slugProjeto: string;
  repoInicialNome?: string | null;
  favoritosIds?: Set<string>;
  aoAlternarFavorito?: (item: Omit<FavoritoProjeto, 'criadoEm'>) => void;
  aoNotificar: (msg: string) => void;
}

export function GitRadarView({
  slugProjeto,
  repoInicialNome,
  favoritosIds,
  aoAlternarFavorito,
  aoNotificar,
}: Props) {
  const [radar, setRadar] = useState<RadarGitProjeto | null>(null);
  const [carregando, setCarregando] = useState<boolean>(false);
  const [busca, setBusca] = useState<string>('');
  const [somenteAlterados, setSomenteAlterados] = useState<boolean>(false);
  const [somenteMultiWt, setSomenteMultiWt] = useState<boolean>(false);
  const [diffDrawer, setDiffDrawer] = useState<{ titulo: string; diff: string; subtitulo: string } | null>(null);
  const [carregandoDiff, setCarregandoDiff] = useState<boolean>(false);

  useEffect(() => {
    if (repoInicialNome) {
      setBusca(repoInicialNome);
      setSomenteAlterados(false);
      setSomenteMultiWt(false);
    }
  }, [repoInicialNome]);

  const carregar = useCallback(
    async (forcar = false) => {
      setCarregando(true);
      try {
        const res = await buscarRadarGitApi(slugProjeto, forcar);
        setRadar(res);
      } catch (err) {
        aoNotificar(`Erro ao ler Git: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setCarregando(false);
      }
    },
    [slugProjeto, aoNotificar],
  );

  useEffect(() => {
    carregar(false);
  }, [carregar]);

  async function abrirDiff(worktree: string, alvo: { arquivo?: string; commit?: string }, subtitulo: string) {
    setCarregandoDiff(true);
    setDiffDrawer({
      titulo: alvo.commit ? `Commit ${alvo.commit}` : alvo.arquivo ?? 'Diff',
      diff: 'Carregando diff...',
      subtitulo,
    });
    try {
      const res = await buscarDiffGitApi(slugProjeto, worktree, alvo);
      setDiffDrawer({ titulo: res.titulo, diff: res.diff, subtitulo });
    } catch (err) {
      setDiffDrawer({
        titulo: 'Erro ao carregar diff',
        diff: err instanceof Error ? err.message : String(err),
        subtitulo,
      });
    } finally {
      setCarregandoDiff(false);
    }
  }

  const repos = radar?.repositorios ?? [];
  const totalRepos = repos.length;
  const totalWorktrees = repos.reduce((acc, r) => acc + r.worktrees.length, 0);
  const totalAlterados = repos.reduce(
    (acc, r) => acc + r.worktrees.reduce((s, w) => s + w.alterados.length, 0),
    0,
  );

  const filtrados = repos.filter(r => {
    const altRepo = r.worktrees.reduce((s, w) => s + w.alterados.length, 0);
    if (somenteAlterados && altRepo === 0) return false;
    if (somenteMultiWt && r.worktrees.length <= 1) return false;
    if (busca.trim()) {
      const q = busca.toLowerCase();
      const bateRepo = r.nome.toLowerCase().includes(q) || r.branchAtual.toLowerCase().includes(q);
      const bateWt = r.worktrees.some(
        w =>
          w.branch.toLowerCase().includes(q) ||
          w.alterados.some(a => a.caminho.toLowerCase().includes(q)) ||
          w.commits.some(c => c.mensagem.toLowerCase().includes(q) || c.hash.toLowerCase().includes(q)),
      );
      return bateRepo || bateWt;
    }
    return true;
  });

  function formatarHora(iso: string): string {
    if (!iso) return '-';
    const dt = new Date(iso);
    return Number.isNaN(dt.getTime()) ? iso : dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-3.5">
          <div className="text-xs text-[#9e9183] uppercase tracking-wider">Repositórios</div>
          <div className="font-serif-vitral text-2xl text-[#e2ba5d] mt-1 tabular-nums">{totalRepos}</div>
        </div>
        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-3.5">
          <div className="text-xs text-[#9e9183] uppercase tracking-wider">Worktrees Descobertos</div>
          <div className="font-serif-vitral text-2xl text-[#f2e7ce] mt-1 tabular-nums">{totalWorktrees}</div>
        </div>
        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-3.5">
          <div className="text-xs text-[#9e9183] uppercase tracking-wider">Arquivos Modificados</div>
          <div
            className={`font-serif-vitral text-2xl mt-1 tabular-nums ${
              totalAlterados > 0 ? 'text-[#e2ba5d]' : 'text-[#7be08a]'
            }`}
          >
            {totalAlterados}
          </div>
        </div>
        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-3.5 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs text-[#9e9183] uppercase tracking-wider">Coleta Git</div>
            <div className="font-mono-vitral text-xs text-[#bfb3a4] mt-1.5">
              {radar ? formatarHora(radar.geradoEm) : 'Aguardando...'}
            </div>
          </div>
          <button
            type="button"
            disabled={carregando}
            onClick={() => carregar(true)}
            className="vitral-focus px-3 py-1.5 rounded border border-[#8a642c] bg-[#29211f] hover:bg-[#352a27] disabled:opacity-50 text-xs text-[#e2ba5d]"
          >
            {carregando ? 'Lendo...' : 'Atualizar Git'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#110d0e] border border-white/[0.08] rounded-lg p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSomenteAlterados(v => !v)}
            className={`vitral-focus px-2.5 py-1 rounded border ${
              somenteAlterados
                ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4]'
            }`}
          >
            Com alterações
          </button>
          <button
            type="button"
            onClick={() => setSomenteMultiWt(v => !v)}
            className={`vitral-focus px-2.5 py-1 rounded border ${
              somenteMultiWt
                ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]'
                : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4]'
            }`}
          >
            Com worktrees extras
          </button>
        </div>
        <input
          type="search"
          value={busca}
          onChange={e => setBusca(e.target.value)}
          placeholder="Buscar repo, branch, arquivo ou commit..."
          className="vitral-focus bg-[#1c1616] border border-[#463a35] rounded px-3 py-1.5 text-xs text-[#f2e7ce] w-full sm:w-72"
        />
      </div>

      {carregando && !radar ? (
        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-8 text-center text-xs text-[#bfb3a4]">
          Coletando branches, worktrees e commits recentes...
        </div>
      ) : filtrados.length === 0 ? (
        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-8 text-center text-xs text-[#bfb3a4]">
          Nenhum repositório corresponde aos filtros aplicados.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtrados.map(repo => (
            <article
              key={repo.nome}
              className="bg-[#110d0e] border border-white/[0.08] rounded-lg overflow-hidden flex flex-col"
            >
              <div className="px-4 py-3 bg-[#1c1616] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {aoAlternarFavorito && (
                      <button
                        type="button"
                        title={favoritosIds?.has(`repo:${repo.nome}`) ? 'Remover favorito' : 'Favoritar repositório'}
                        onClick={() =>
                          aoAlternarFavorito({
                            id: `repo:${repo.nome}`,
                            tipo: 'repositorio',
                            titulo: repo.nome,
                            subtitulo: repo.branchAtual,
                            alvo: repo.nome,
                          })
                        }
                        className={`vitral-focus text-sm leading-none ${
                          favoritosIds?.has(`repo:${repo.nome}`)
                            ? 'text-[#e2ba5d]'
                            : 'text-[#7d7166] hover:text-[#e2ba5d]'
                        }`}
                      >
                        {favoritosIds?.has(`repo:${repo.nome}`) ? '★' : '☆'}
                      </button>
                    )}
                    <h3 className="font-serif-vitral text-sm text-[#e2ba5d]">{repo.nome}</h3>
                    <span className="font-mono-vitral text-[11px] px-2 py-0.5 rounded bg-[#29211f] border border-[#463a35] text-[#f2e7ce]">
                      {repo.branchAtual}
                    </span>
                    <span className="font-mono-vitral text-[11px] text-[#9e9183]">
                      base: {repo.branchBase}
                    </span>
                  </div>
                  <div className="font-mono-vitral text-[11px] text-[#7d7166] truncate mt-0.5">
                    {repo.caminho}
                  </div>
                </div>
                {repo.erro ? (
                  <span className="px-2 py-0.5 rounded border border-[#961b26] bg-[#470b12]/70 text-[11px] text-[#f08a96]">
                    {repo.erro}
                  </span>
                ) : (
                  <span className="font-mono-vitral text-xs text-[#bfb3a4]">
                    {repo.worktrees.length} worktree(s)
                  </span>
                )}
              </div>

              <div className="p-4 space-y-3">
                {repo.worktrees.map(wt => (
                  <div key={wt.caminho} className="bg-[#1c1616] border border-[#463a35]/80 rounded-md p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-mono-vitral text-[#e2ba5d] font-medium">{wt.branch}</span>
                        <div className="font-mono-vitral text-[11px] text-[#9e9183] truncate">{wt.caminho}</div>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono-vitral text-[11px] shrink-0">
                        <span className="px-1.5 py-0.5 rounded bg-[#080607] border border-[#463a35] text-[#7be08a]">
                          +{wt.ahead}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#080607] border border-[#463a35] text-[#bfb3a4]">
                          -{wt.behind}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded border ${
                            wt.alterados.length > 0
                              ? 'border-[#8a642c] bg-[#e2ba5d]/10 text-[#e2ba5d]'
                              : 'border-[#463a35] text-[#7be08a]'
                          }`}
                        >
                          {wt.alterados.length > 0 ? `${wt.alterados.length} alt.` : 'Limpo'}
                        </span>
                      </div>
                    </div>

                    {wt.alterados.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] uppercase tracking-wider text-[#9e9183]">
                          Alterações Locais (clique para ver diff)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {wt.alterados.slice(0, 12).map(arq => (
                            <button
                              key={arq.caminho}
                              type="button"
                              onClick={() => abrirDiff(wt.caminho, { arquivo: arq.caminho }, `${repo.nome} · ${wt.branch}`)}
                              className="vitral-focus inline-flex items-center gap-1.5 px-2 py-1 rounded bg-[#080607] border border-[#463a35] hover:border-[#8a642c] font-mono-vitral text-[11px] text-[#f2e7ce]"
                            >
                              <span className="text-[#e2ba5d]">{arq.status}</span>
                              <span className="truncate max-w-[220px]">{arq.caminho}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {wt.commits.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] uppercase tracking-wider text-[#9e9183]">
                          Últimos Commits
                        </div>
                        <ul className="space-y-1">
                          {wt.commits.slice(0, 5).map(c => (
                            <li key={c.hash}>
                              <button
                                type="button"
                                onClick={() => abrirDiff(wt.caminho, { commit: c.hash }, `${repo.nome} · ${wt.branch}`)}
                                className="vitral-focus w-full text-left flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-[#110d0e] text-xs"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono-vitral text-[#e2ba5d] shrink-0">{c.hash}</span>
                                  <span className="text-[#f2e7ce] truncate">{c.mensagem}</span>
                                </span>
                                <span className="font-mono-vitral text-[11px] text-[#9e9183] shrink-0">
                                  {c.data.slice(0, 10)}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      {diffDrawer && (
        <>
          <div
            onClick={() => setDiffDrawer(null)}
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-[1px]"
          />
          <aside className="v-drawer-in fixed top-0 right-0 bottom-0 z-50 w-full max-w-3xl bg-[#110d0e] border-l border-[#8a642c] shadow-2xl flex flex-col">
            <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#1c1616] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono-vitral text-xs text-[#9e9183]">{diffDrawer.subtitulo}</div>
                <h3 className="font-serif-vitral text-base text-[#e2ba5d] truncate">{diffDrawer.titulo}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDiffDrawer(null)}
                className="vitral-focus px-3 py-1 rounded border border-[#463a35] hover:border-[#8a642c] text-xs text-[#bfb3a4]"
              >
                Fechar
              </button>
            </div>
            <div className="flex-1 overflow-auto vitral-scroll p-4 bg-[#080607]">
              {carregandoDiff ? (
                <div className="text-xs text-[#bfb3a4]">Carregando diff...</div>
              ) : (
                <pre className="font-mono-vitral text-xs leading-relaxed whitespace-pre-wrap break-words">
                  {diffDrawer.diff.split('\n').map((linha, idx) => {
                    const cls = linha.startsWith('+') && !linha.startsWith('+++')
                      ? 'text-[#7be08a] bg-[#7be08a]/5 block px-1'
                      : linha.startsWith('-') && !linha.startsWith('---')
                        ? 'text-[#f08a96] bg-[#961b26]/15 block px-1'
                        : linha.startsWith('@@')
                          ? 'text-[#e2ba5d] block px-1 pt-1'
                          : linha.startsWith('diff ') || linha.startsWith('index ') || linha.startsWith('---') || linha.startsWith('+++')
                            ? 'text-[#9e9183] block px-1'
                            : 'text-[#bfb3a4] block px-1';
                    return (
                      <span key={idx} className={cls}>
                        {linha || ' '}
                      </span>
                    );
                  })}
                </pre>
              )}
            </div>
          </aside>
        </>
      )}
    </section>
  );
}
