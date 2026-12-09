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
        <div className="bg-v-card border border-v-subtle rounded-lg p-3.5">
          <div className="text-xs text-v-dim uppercase tracking-wider">Repositórios</div>
          <div className="font-serif-vitral text-2xl text-v-accent mt-1 tabular-nums">{totalRepos}</div>
        </div>
        <div className="bg-v-card border border-v-subtle rounded-lg p-3.5">
          <div className="text-xs text-v-dim uppercase tracking-wider">Worktrees Descobertos</div>
          <div className="font-serif-vitral text-2xl text-v-ivory mt-1 tabular-nums">{totalWorktrees}</div>
        </div>
        <div className="bg-v-card border border-v-subtle rounded-lg p-3.5">
          <div className="text-xs text-v-dim uppercase tracking-wider">Arquivos Modificados</div>
          <div
            className={`font-serif-vitral text-2xl mt-1 tabular-nums ${
              totalAlterados > 0 ? 'text-v-accent' : 'text-v-ok'
            }`}
          >
            {totalAlterados}
          </div>
        </div>
        <div className="bg-v-card border border-v-subtle rounded-lg p-3.5 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs text-v-dim uppercase tracking-wider">Coleta Git</div>
            <div className="font-mono-vitral text-xs text-v-muted mt-1.5">
              {radar ? formatarHora(radar.geradoEm) : 'Aguardando...'}
            </div>
          </div>
          <button
            type="button"
            disabled={carregando}
            onClick={() => carregar(true)}
            className="vitral-focus px-3 py-1.5 rounded border border-v-accent-dim bg-v-elev hover:bg-v-elev disabled:opacity-50 text-xs text-v-accent"
          >
            {carregando ? 'Lendo...' : 'Atualizar Git'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 bg-v-surface border border-v-subtle rounded-lg p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSomenteAlterados(v => !v)}
            className={`vitral-focus px-2.5 py-1 rounded border ${
              somenteAlterados
                ? 'border-v-accent-dim bg-v-elev text-v-accent'
                : 'border-v-border bg-v-card text-v-muted'
            }`}
          >
            Com alterações
          </button>
          <button
            type="button"
            onClick={() => setSomenteMultiWt(v => !v)}
            className={`vitral-focus px-2.5 py-1 rounded border ${
              somenteMultiWt
                ? 'border-v-accent-dim bg-v-elev text-v-accent'
                : 'border-v-border bg-v-card text-v-muted'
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
          className="vitral-focus bg-v-card border border-v-border rounded px-3 py-1.5 text-xs text-v-ivory w-full sm:w-72"
        />
      </div>

      {carregando && !radar ? (
        <div className="bg-v-card border border-v-subtle rounded-lg p-8 text-center text-xs text-v-muted">
          Coletando branches, worktrees e commits recentes...
        </div>
      ) : filtrados.length === 0 ? (
        <div className="bg-v-card border border-v-subtle rounded-lg p-8 text-center text-xs text-v-muted">
          Nenhum repositório corresponde aos filtros aplicados.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtrados.map(repo => (
            <article
              key={repo.nome}
              className="bg-v-surface border border-v-subtle rounded-lg overflow-hidden flex flex-col"
            >
              <div className="px-4 py-3 bg-v-card border-b border-v-subtle flex flex-wrap items-center justify-between gap-2">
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
                            ? 'text-v-accent'
                            : 'text-v-dim hover:text-v-accent'
                        }`}
                      >
                        {favoritosIds?.has(`repo:${repo.nome}`) ? '★' : '☆'}
                      </button>
                    )}
                    <h3 className="font-serif-vitral text-sm text-v-accent">{repo.nome}</h3>
                    <span className="font-mono-vitral text-[11px] px-2 py-0.5 rounded bg-v-elev border border-v-border text-v-ivory">
                      {repo.branchAtual}
                    </span>
                    <span className="font-mono-vitral text-[11px] text-v-dim">
                      base: {repo.branchBase}
                    </span>
                  </div>
                  <div className="font-mono-vitral text-[11px] text-v-dim truncate mt-0.5">
                    {repo.caminho}
                  </div>
                </div>
                {repo.erro ? (
                  <span className="px-2 py-0.5 rounded border border-v-crimson bg-v-blood/70 text-[11px] text-v-err">
                    {repo.erro}
                  </span>
                ) : (
                  <span className="font-mono-vitral text-xs text-v-muted">
                    {repo.worktrees.length} worktree(s)
                  </span>
                )}
              </div>

              <div className="p-4 space-y-3">
                {repo.worktrees.map(wt => (
                  <div key={wt.caminho} className="bg-v-card border border-v-border/80 rounded-md p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-mono-vitral text-v-accent font-medium">{wt.branch}</span>
                        <div className="font-mono-vitral text-[11px] text-v-dim truncate">{wt.caminho}</div>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono-vitral text-[11px] shrink-0">
                        <span className="px-1.5 py-0.5 rounded bg-v-bg border border-v-border text-v-ok">
                          +{wt.ahead}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-v-bg border border-v-border text-v-muted">
                          -{wt.behind}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded border ${
                            wt.alterados.length > 0
                              ? 'border-v-accent-dim bg-v-accent/10 text-v-accent'
                              : 'border-v-border text-v-ok'
                          }`}
                        >
                          {wt.alterados.length > 0 ? `${wt.alterados.length} alt.` : 'Limpo'}
                        </span>
                      </div>
                    </div>

                    {wt.alterados.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] uppercase tracking-wider text-v-dim">
                          Alterações Locais (clique para ver diff)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {wt.alterados.slice(0, 12).map(arq => (
                            <button
                              key={arq.caminho}
                              type="button"
                              onClick={() => abrirDiff(wt.caminho, { arquivo: arq.caminho }, `${repo.nome} · ${wt.branch}`)}
                              className="vitral-focus inline-flex items-center gap-1.5 px-2 py-1 rounded bg-v-bg border border-v-border hover:border-v-accent-dim font-mono-vitral text-[11px] text-v-ivory"
                            >
                              <span className="text-v-accent">{arq.status}</span>
                              <span className="truncate max-w-[220px]">{arq.caminho}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {wt.commits.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] uppercase tracking-wider text-v-dim">
                          Últimos Commits
                        </div>
                        <ul className="space-y-1">
                          {wt.commits.slice(0, 5).map(c => (
                            <li key={c.hash}>
                              <button
                                type="button"
                                onClick={() => abrirDiff(wt.caminho, { commit: c.hash }, `${repo.nome} · ${wt.branch}`)}
                                className="vitral-focus w-full text-left flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-v-surface text-xs"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono-vitral text-v-accent shrink-0">{c.hash}</span>
                                  <span className="text-v-ivory truncate">{c.mensagem}</span>
                                </span>
                                <span className="font-mono-vitral text-[11px] text-v-dim shrink-0">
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
          <aside className="v-drawer-in fixed top-0 right-0 bottom-0 z-50 w-full max-w-3xl bg-v-surface border-l border-v-accent-dim shadow-2xl flex flex-col">
            <div className="px-5 py-3.5 border-b border-v-subtle bg-v-card flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono-vitral text-xs text-v-dim">{diffDrawer.subtitulo}</div>
                <h3 className="font-serif-vitral text-base text-v-accent truncate">{diffDrawer.titulo}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDiffDrawer(null)}
                className="vitral-focus px-3 py-1 rounded border border-v-border hover:border-v-accent-dim text-xs text-v-muted"
              >
                Fechar
              </button>
            </div>
            <div className="flex-1 overflow-auto vitral-scroll p-4 bg-v-bg">
              {carregandoDiff ? (
                <div className="space-y-2.5 p-1" aria-label="Carregando diff">
                  <div className="h-3.5 w-2/3 v-skeleton" />
                  <div className="h-3 w-full v-skeleton" />
                  <div className="h-3 w-11/12 v-skeleton" />
                  <div className="h-3 w-4/5 v-skeleton" />
                  <div className="h-3 w-3/4 v-skeleton" />
                </div>
              ) : (
                <pre className="font-mono-vitral text-xs leading-relaxed whitespace-pre-wrap break-words">
                  {diffDrawer.diff.split('\n').map((linha, idx) => {
                    const cls = linha.startsWith('+') && !linha.startsWith('+++')
                      ? 'text-v-ok bg-v-ok/5 block px-1'
                      : linha.startsWith('-') && !linha.startsWith('---')
                        ? 'text-v-err bg-v-crimson/15 block px-1'
                        : linha.startsWith('@@')
                          ? 'text-v-accent block px-1 pt-1'
                          : linha.startsWith('diff ') || linha.startsWith('index ') || linha.startsWith('---') || linha.startsWith('+++')
                            ? 'text-v-dim block px-1'
                            : 'text-v-muted block px-1';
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
