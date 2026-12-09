import { useCallback, useEffect, useState } from 'react';
import { buscarConteudoDocumentoApi, buscarDocumentosApi, resolverCaminhoApi } from '../api';
import type { DocumentoItem, FavoritoProjeto } from '../types';
import { MarkdownViewer } from './MarkdownViewer';

const CATEGORIAS: Array<{ id: string; label: string }> = [
  { id: 'todas', label: 'Todos' },
  { id: 'contrato', label: 'Contratos' },
  { id: 'pendencia', label: 'Pendências' },
  { id: 'mapa', label: 'Mapas' },
  { id: 'checkpoint', label: 'Checkpoints' },
  { id: 'documento', label: 'Docs' },
];

interface Props {
  slugProjeto: string;
  docInicialId?: string | null;
  favoritosIds?: Set<string>;
  aoAlternarFavorito?: (item: Omit<FavoritoProjeto, 'criadoEm'>) => void;
  aoNotificar: (msg: string) => void;
  aoAbrirFontes: () => void;
}

export function BibliotecaView({
  slugProjeto,
  docInicialId,
  favoritosIds,
  aoAlternarFavorito,
  aoNotificar,
  aoAbrirFontes,
}: Props) {
  const [docs, setDocs] = useState<DocumentoItem[]>([]);
  const [carregandoLista, setCarregandoLista] = useState(false);
  const [categoria, setCategoria] = useState('todas');
  const [busca, setBusca] = useState('');
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [conteudoTexto, setConteudoTexto] = useState<string>('');
  const [carregandoDoc, setCarregandoDoc] = useState(false);
  const [zoom, setZoom] = useState(1);

  const carregarLista = useCallback(async () => {
    setCarregandoLista(true);
    try {
      const res = await buscarDocumentosApi(slugProjeto);
      setDocs(res.documentos);
      if (res.documentos.length > 0) {
        setSelecionadoId(prev =>
          prev && res.documentos.some(d => d.id === prev) ? prev : res.documentos[0].id,
        );
      } else {
        setSelecionadoId(null);
      }
    } catch (err) {
      aoNotificar(`Erro ao listar documentos: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCarregandoLista(false);
    }
  }, [slugProjeto, aoNotificar]);

  useEffect(() => {
    carregarLista();
  }, [carregarLista]);

  useEffect(() => {
    if (docInicialId && docs.some(d => d.id === docInicialId)) {
      setSelecionadoId(docInicialId);
    }
  }, [docInicialId, docs]);

  const selecionado = docs.find(d => d.id === selecionadoId) ?? null;

  useEffect(() => {
    if (!selecionado) {
      setConteudoTexto('');
      return;
    }
    setZoom(1);
    if (selecionado.extensao === '.md' || selecionado.extensao === '.json') {
      let ativo = true;
      setCarregandoDoc(true);
      buscarConteudoDocumentoApi(slugProjeto, selecionado.origemIdx, selecionado.caminhoRelativo)
        .then(res => {
          if (!ativo) return;
          if (res.tipo === 'json') {
            try {
              setConteudoTexto(JSON.stringify(JSON.parse(res.conteudo), null, 2));
            } catch {
              setConteudoTexto(res.conteudo);
            }
          } else {
            setConteudoTexto(res.conteudo);
          }
        })
        .catch(err => {
          if (ativo) setConteudoTexto(`Erro ao ler arquivo: ${err instanceof Error ? err.message : String(err)}`);
        })
        .finally(() => {
          if (ativo) setCarregandoDoc(false);
        });
      return () => {
        ativo = false;
      };
    }
  }, [slugProjeto, selecionado]);

  const filtrados = docs.filter(d => {
    if (categoria !== 'todas' && d.categoria !== categoria) return false;
    if (busca.trim()) {
      const q = busca.toLowerCase();
      return (
        d.titulo.toLowerCase().includes(q) ||
        d.caminhoRelativo.toLowerCase().includes(q) ||
        d.extensao.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const urlDocumento = (d: DocumentoItem) =>
    resolverCaminhoApi(
      `api/documento?projeto=${encodeURIComponent(slugProjeto)}&origem=${d.origemIdx}&arquivo=${encodeURIComponent(d.caminhoRelativo)}`,
    );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-v-surface border border-v-subtle rounded-lg p-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIAS.map(c => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoria(c.id)}
              className={`vitral-focus px-2.5 py-1 rounded border ${
                categoria === c.id
                  ? 'border-v-accent-dim bg-v-elev text-v-accent'
                  : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <input
            type="search"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar contrato, mapa, pendência..."
            className="vitral-focus flex-1 sm:w-64 bg-v-card border border-v-border rounded px-3 py-1.5 text-xs text-v-ivory"
          />
          <button
            type="button"
            onClick={aoAbrirFontes}
            className="vitral-focus px-2.5 py-1.5 rounded border border-v-accent-dim bg-v-elev text-v-accent shrink-0"
          >
            Vincular pastas
          </button>
          <button
            type="button"
            disabled={carregandoLista}
            onClick={carregarLista}
            className="vitral-focus px-2.5 py-1.5 rounded border border-v-border bg-v-card text-v-muted hover:text-v-ivory shrink-0"
          >
            {carregandoLista ? '...' : 'Atualizar'}
          </button>
        </div>
      </div>

      {docs.length === 0 && !carregandoLista ? (
        <div className="bg-v-card border border-v-subtle rounded-lg p-8 text-center space-y-3">
          <div className="font-serif-vitral text-base text-v-accent">Nenhum Documento Vinculado</div>
          <p className="text-xs text-v-muted max-w-lg mx-auto">
            Vincule a pasta de documentação, contratos e mapas do projeto para navegar por tudo aqui sem sair do Vitral.
          </p>
          <button
            type="button"
            onClick={aoAbrirFontes}
            className="vitral-focus px-4 py-2 rounded border border-v-accent-dim bg-v-crimson hover:bg-v-crimson text-xs font-medium text-v-ivory"
          >
            Vincular pastas de documentos
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <aside className="lg:col-span-4 bg-v-surface border border-v-subtle rounded-lg overflow-hidden flex flex-col max-h-[75vh]">
            <div className="px-3.5 py-2.5 border-b border-v-subtle bg-v-card flex items-center justify-between text-xs">
              <span className="font-serif-vitral text-v-accent">Arquivos ({filtrados.length})</span>
              <span className="font-mono-vitral text-v-dim">.md · .html · .png · .json</span>
            </div>
            <div className="flex-1 overflow-y-auto vitral-scroll p-2 space-y-1.5">
              {filtrados.map(d => {
                const favId = `doc:${d.id}`;
                const ehFav = Boolean(favoritosIds?.has(favId));
                return (
                <div
                  key={d.id}
                  onClick={() => setSelecionadoId(d.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') setSelecionadoId(d.id);
                  }}
                  className={`vitral-focus v-card-lift w-full text-left p-2.5 rounded-md border cursor-pointer ${
                    d.id === selecionadoId
                      ? 'border-v-accent-dim bg-v-elev'
                      : 'border-v-subtle bg-v-card hover:border-v-accent-dim/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-v-ivory truncate">{d.titulo}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {aoAlternarFavorito && (
                        <button
                          type="button"
                          title={ehFav ? 'Remover dos favoritos' : 'Fixar nos favoritos'}
                          onClick={e => {
                            e.stopPropagation();
                            aoAlternarFavorito({
                              id: favId,
                              tipo: 'documento',
                              titulo: d.titulo,
                              subtitulo: d.caminhoRelativo,
                              alvo: d.id,
                              origemIdx: d.origemIdx,
                            });
                          }}
                          className={`vitral-focus px-1 text-sm leading-none ${
                            ehFav ? 'text-v-accent' : 'text-v-dim hover:text-v-accent'
                          }`}
                        >
                          {ehFav ? '★' : '☆'}
                        </button>
                      )}
                      <span className="font-mono-vitral text-[11px] px-1.5 py-0.5 rounded bg-v-bg border border-v-border text-v-accent">
                        {d.extensao}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-vitral text-v-dim mt-1">
                    <span className="truncate">{d.caminhoRelativo}</span>
                    <span className="shrink-0">{d.atualizadoEm.slice(0, 10)}</span>
                  </div>
                </div>
                );
              })}
              {filtrados.length === 0 && (
                <div className="text-xs text-v-dim text-center py-6">Nenhum arquivo nessa categoria.</div>
              )}
            </div>
          </aside>

          <div className="lg:col-span-8 bg-v-surface border border-v-subtle rounded-lg overflow-hidden flex flex-col min-h-[55vh] max-h-[75vh]">
            {!selecionado ? (
              <div className="flex-1 flex items-center justify-center p-8 text-xs text-v-dim">
                Selecione um arquivo na lista ao lado para visualizar.
              </div>
            ) : (
              <>
                <div className="px-4 py-3 border-b border-v-subtle bg-v-card flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-serif-vitral text-sm text-v-accent truncate">{selecionado.titulo}</h3>
                    <div className="font-mono-vitral text-[11px] text-v-dim truncate">
                      {selecionado.caminhoRelativo} · {Math.max(1, Math.round(selecionado.tamanhoBytes / 1024))} KB
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs shrink-0">
                    {aoAlternarFavorito && (
                      <button
                        type="button"
                        onClick={() =>
                          aoAlternarFavorito({
                            id: `doc:${selecionado.id}`,
                            tipo: 'documento',
                            titulo: selecionado.titulo,
                            subtitulo: selecionado.caminhoRelativo,
                            alvo: selecionado.id,
                            origemIdx: selecionado.origemIdx,
                          })
                        }
                        className={`vitral-focus px-2.5 py-1 rounded border ${
                          favoritosIds?.has(`doc:${selecionado.id}`)
                            ? 'border-v-accent-dim bg-v-elev text-v-accent'
                            : 'border-v-border text-v-muted hover:border-v-accent-dim'
                        }`}
                      >
                        {favoritosIds?.has(`doc:${selecionado.id}`) ? '★ Favorito' : '☆ Favoritar'}
                      </button>
                    )}
                    {selecionado.extensao === '.html' && (
                      <a
                        href={urlDocumento(selecionado)}
                        target="_blank"
                        rel="noreferrer"
                        className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev text-v-accent"
                      >
                        Abrir em nova aba
                      </a>
                    )}
                    {(selecionado.extensao === '.png' ||
                      selecionado.extensao === '.jpg' ||
                      selecionado.extensao === '.jpeg' ||
                      selecionado.extensao === '.webp' ||
                      selecionado.extensao === '.svg') && (
                      <>
                        <button
                          type="button"
                          onClick={() => setZoom(0.75)}
                          className="vitral-focus px-2 py-1 rounded border border-v-border text-v-muted"
                        >
                          75%
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoom(1)}
                          className="vitral-focus px-2 py-1 rounded border border-v-border text-v-muted"
                        >
                          100%
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoom(1.4)}
                          className="vitral-focus px-2 py-1 rounded border border-v-border text-v-muted"
                        >
                          140%
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-auto vitral-scroll p-4">
                  {selecionado.extensao === '.html' ? (
                    <iframe
                      sandbox="allow-scripts"
                      src={urlDocumento(selecionado)}
                      title={selecionado.titulo}
                      className="w-full h-[62vh] rounded border border-v-border bg-white"
                    />
                  ) : selecionado.extensao === '.md' ? (
                    carregandoDoc ? (
                      <div className="space-y-2.5" aria-label="Carregando documento">
                        <div className="h-4 w-1/2 v-skeleton" />
                        <div className="h-3 w-full v-skeleton" />
                        <div className="h-3 w-5/6 v-skeleton" />
                        <div className="h-3 w-4/5 v-skeleton" />
                      </div>
                    ) : (
                      <MarkdownViewer conteudo={conteudoTexto} />
                    )
                  ) : selecionado.extensao === '.json' ? (
                    carregandoDoc ? (
                      <div className="space-y-2.5" aria-label="Carregando JSON">
                        <div className="h-3.5 w-1/3 v-skeleton" />
                        <div className="h-3 w-full v-skeleton" />
                        <div className="h-3 w-3/4 v-skeleton" />
                      </div>
                    ) : (
                      <pre className="font-mono-vitral text-xs text-v-ivory bg-v-bg border border-v-border rounded p-3 overflow-x-auto vitral-scroll">
                        {conteudoTexto}
                      </pre>
                    )
                  ) : (
                    <div className="bg-v-bg rounded border border-v-border p-3 flex items-center justify-center min-h-[45vh] overflow-auto">
                      <img
                        src={urlDocumento(selecionado)}
                        alt={selecionado.titulo}
                        style={{ transform: `scale(${zoom})`, transition: 'transform 0.15s ease' }}
                        className="max-w-full max-h-[60vh] object-contain"
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
