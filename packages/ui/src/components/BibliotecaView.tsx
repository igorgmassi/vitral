import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buscarConteudoDocumentoApi,
  buscarDocumentosApi,
  buscarMemoriaApi,
  buscarSugestoesMemoriaApi,
  reindexarMemoriaApi,
  resolverCaminhoApi,
} from '../api';
import type { DocumentoItem, FavoritoProjeto, ResultadoBuscaMemoria, SugestaoConexaoMemoria } from '../types';
import { MarkdownViewer } from './MarkdownViewer';

function normalizarChaveDoc(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.md$/i, '')
    .replace(/[\s_]+/g, '-');
}

function resolverAlvoWikilink(alvo: string, docs: DocumentoItem[]): DocumentoItem | undefined {
  const chave = normalizarChaveDoc(alvo);
  if (!chave) return undefined;
  const folha = chave.includes('/') ? chave.split('/').pop() ?? chave : chave;
  return (
    docs.find(d => normalizarChaveDoc(d.caminhoRelativo) === chave) ??
    docs.find(d => normalizarChaveDoc(d.nome) === folha) ??
    docs.find(d => normalizarChaveDoc(d.titulo) === folha)
  );
}

function corNoGrafo(doc: DocumentoItem): string {
  const tags = doc.tags ?? [];
  if (doc.nome.toLowerCase() === 'home.md' || tags.includes('moc')) return 'var(--v-gold)';
  if (tags.includes('adr') || doc.categoria === 'mapa') return 'var(--v-temp)';
  if (doc.categoria === 'contrato' || tags.includes('contratos')) return 'var(--v-ok)';
  return 'var(--v-info)';
}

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
  const [modoVisualizacao, setModoVisualizacao] = useState<'lista' | 'grafo'>('lista');
  const [soConectadosGrafo, setSoConectadosGrafo] = useState(true);
  const [noHoverGrafo, setNoHoverGrafo] = useState<string | null>(null);
  const [resultadosFts, setResultadosFts] = useState<ResultadoBuscaMemoria[] | null>(null);
  const [buscandoFts, setBuscandoFts] = useState(false);
  const [reindexandoDb, setReindexandoDb] = useState(false);
  const [sugestoesAbertas, setSugestoesAbertas] = useState(false);
  const [sugestoesConexao, setSugestoesConexao] = useState<SugestaoConexaoMemoria[]>([]);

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

  async function executarBuscaFts() {
    const q = busca.trim();
    if (!q) {
      setResultadosFts(null);
      return;
    }
    setBuscandoFts(true);
    try {
      const res = await buscarMemoriaApi(slugProjeto, q, 12);
      setResultadosFts(res.resultados);
    } catch (err) {
      aoNotificar(`Erro na busca FTS5: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBuscandoFts(false);
    }
  }

  async function executarReindexacaoMemoria() {
    setReindexandoDb(true);
    try {
      const res = await reindexarMemoriaApi(slugProjeto);
      aoNotificar(
        `SQLite ${res.resumo.totalDocumentos} docs (${res.resumo.reindexados} atualizados)`,
      );
      if (sugestoesAbertas) {
        const s = await buscarSugestoesMemoriaApi(slugProjeto);
        setSugestoesConexao(s.sugestoes);
      }
    } catch (err) {
      aoNotificar(`Erro ao reindexar: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setReindexandoDb(false);
    }
  }

  async function alternarSugestoes() {
    const prox = !sugestoesAbertas;
    setSugestoesAbertas(prox);
    if (prox) {
      try {
        const res = await buscarSugestoesMemoriaApi(slugProjeto);
        setSugestoesConexao(res.sugestoes);
      } catch (err) {
        aoNotificar(`Erro ao sugerir conexões: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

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
        d.extensao.toLowerCase().includes(q) ||
        (d.tags ?? []).some(t => t.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const { backlinksPorDocId, arestasRede, grauPorDocId } = useMemo(() => {
    const backlinks = new Map<string, DocumentoItem[]>();
    const pares = new Map<string, { de: string; para: string }>();
    const grau = new Map<string, number>();

    for (const d of docs) {
      if (!d.linksInternos?.length) continue;
      for (const alvoRaw of d.linksInternos) {
        const dest = resolverAlvoWikilink(alvoRaw, docs);
        if (!dest || dest.id === d.id) continue;
        const list = backlinks.get(dest.id) ?? [];
        if (!list.some(x => x.id === d.id)) {
          list.push(d);
          backlinks.set(dest.id, list);
        }
        const chaveAresta = [d.id, dest.id].sort().join('::');
        if (!pares.has(chaveAresta)) {
          pares.set(chaveAresta, { de: d.id, para: dest.id });
          grau.set(d.id, (grau.get(d.id) ?? 0) + 1);
          grau.set(dest.id, (grau.get(dest.id) ?? 0) + 1);
        }
      }
    }
    return {
      backlinksPorDocId: backlinks,
      arestasRede: Array.from(pares.values()),
      grauPorDocId: grau,
    };
  }, [docs]);

  const abrirWikilink = useCallback(
    (alvo: string) => {
      const encontrado = resolverAlvoWikilink(alvo, docs);
      if (encontrado) {
        setSelecionadoId(encontrado.id);
      } else {
        aoNotificar(`Nota vinculada [[${alvo}]] não está nas pastas vinculadas deste projeto.`);
      }
    },
    [docs, aoNotificar],
  );

  const grafoCalculado = useMemo(() => {
    const W = 640;
    const H = 500;
    const cx = W / 2;
    const cy = H / 2;
    const mds = filtrados.filter(d => d.extensao === '.md');
    const conectados = mds.filter(d => (grauPorDocId.get(d.id) ?? 0) > 0);
    const pool = (soConectadosGrafo && conectados.length > 0 ? conectados : mds)
      .slice()
      .sort((a, b) => (grauPorDocId.get(b.id) ?? 0) - (grauPorDocId.get(a.id) ?? 0) || a.nome.localeCompare(b.nome))
      .slice(0, 36);

    const pos = new Map<string, { x: number; y: number }>();
    if (pool.length > 0) {
      const centro = pool.find(d => d.nome.toLowerCase() === 'home.md') ?? pool[0];
      pos.set(centro.id, { x: cx, y: cy });
      const restantes = pool.filter(d => d.id !== centro.id);
      const anel1Count = Math.min(8, restantes.length);
      const anel1 = restantes.slice(0, anel1Count);
      const anel2 = restantes.slice(anel1Count);

      anel1.forEach((d, idx) => {
        const ang = (idx / Math.max(1, anel1.length)) * Math.PI * 2 - Math.PI / 2;
        const r = anel2.length > 0 ? 128 : 168;
        pos.set(d.id, { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r });
      });

      anel2.forEach((d, idx) => {
        const ang = (idx / Math.max(1, anel2.length)) * Math.PI * 2 - Math.PI / 2 + 0.18;
        pos.set(d.id, { x: cx + Math.cos(ang) * 212, y: cy + Math.sin(ang) * 194 });
      });
    }

    const idsNoGrafo = new Set(pool.map(d => d.id));
    const arestas = arestasRede.filter(a => idsNoGrafo.has(a.de) && idsNoGrafo.has(a.para));
    return { W, H, nos: pool, pos, arestas, totalConectados: conectados.length };
  }, [filtrados, grauPorDocId, arestasRede, soConectadosGrafo]);

  const backlinksAtuais = selecionado ? backlinksPorDocId.get(selecionado.id) ?? [] : [];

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

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="inline-flex rounded border border-v-border bg-v-card p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setModoVisualizacao('lista')}
              className={`vitral-focus px-2.5 py-1 rounded transition-colors ${
                modoVisualizacao === 'lista'
                  ? 'bg-v-elev text-v-accent font-medium'
                  : 'text-v-muted hover:text-v-ivory'
              }`}
            >
              Lista
            </button>
            <button
              type="button"
              onClick={() => setModoVisualizacao('grafo')}
              className={`vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors ${
                modoVisualizacao === 'grafo'
                  ? 'bg-v-elev text-v-accent font-medium'
                  : 'text-v-muted hover:text-v-ivory'
              }`}
            >
              <span>Rede (Grafo)</span>
              {arestasRede.length > 0 && (
                <span className="font-mono-vitral text-[10px]" style={{ color: 'var(--v-temp)' }}>
                  {arestasRede.length}
                </span>
              )}
            </button>
          </div>
          <input
            type="search"
            value={busca}
            onChange={e => {
              const v = e.target.value;
              setBusca(v);
              if (!v.trim()) setResultadosFts(null);
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') executarBuscaFts();
            }}
            placeholder="Buscar contrato, mapa, pendência..."
            className="vitral-focus flex-1 sm:w-64 bg-v-card border border-v-border rounded px-3 py-1.5 text-xs text-v-ivory"
          />
          <button
            type="button"
            disabled={buscandoFts || !busca.trim()}
            onClick={executarBuscaFts}
            title="Buscar dentro do conteúdo completo via SQLite FTS5"
            className="vitral-focus px-2.5 py-1.5 rounded border border-v-accent-dim bg-v-elev text-v-accent shrink-0 disabled:opacity-50"
          >
            {buscandoFts ? '...' : '⚡ FTS5'}
          </button>
          <button
            type="button"
            disabled={reindexandoDb}
            onClick={executarReindexacaoMemoria}
            title="Atualizar índice SQLite FTS5 deste projeto"
            className="vitral-focus px-2.5 py-1.5 rounded border border-v-border bg-v-card text-v-muted hover:text-v-ivory shrink-0"
          >
            {reindexandoDb ? '...' : '↻ SQLite'}
          </button>
          <button
            type="button"
            onClick={alternarSugestoes}
            className={`vitral-focus px-2.5 py-1.5 rounded border shrink-0 ${
              sugestoesAbertas
                ? 'border-v-accent-dim bg-v-elev text-v-accent'
                : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
            }`}
          >
            Sugestões
          </button>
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

      {sugestoesAbertas && (
        <div className="bg-v-surface border border-v-accent-dim/70 rounded-lg p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-serif-vitral text-v-accent">
              Conexões Semânticas Sugeridas ({sugestoesConexao.length})
            </span>
            <button
              type="button"
              onClick={() => setSugestoesAbertas(false)}
              className="vitral-focus text-v-dim hover:text-v-ivory"
            >
              Fechar
            </button>
          </div>
          {sugestoesConexao.length === 0 ? (
            <div className="text-v-dim">Nenhuma sugestão pendente — todas as notas com termos comuns já estão ligadas.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {sugestoesConexao.map((s, idx) => (
                <div
                  key={`${s.origemId}-${s.destinoId}-${idx}`}
                  className="p-2 rounded border border-v-subtle bg-v-card flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-v-ivory truncate">
                      <button
                        type="button"
                        onClick={() => setSelecionadoId(s.origemId)}
                        className="hover:text-v-accent underline-offset-2 hover:underline"
                      >
                        {s.origemTitulo}
                      </button>{' '}
                      <span className="text-v-dim">↔</span>{' '}
                      <button
                        type="button"
                        onClick={() => setSelecionadoId(s.destinoId)}
                        className="hover:text-v-accent underline-offset-2 hover:underline"
                      >
                        {s.destinoTitulo}
                      </button>
                    </div>
                    <div className="font-mono-vitral text-[10px] text-v-dim truncate">
                      Termos comuns: {s.termosComuns.join(', ')}
                    </div>
                  </div>
                  <span className="font-mono-vitral text-[10px] px-1.5 py-0.5 rounded bg-v-elev text-v-accent shrink-0">
                    +{s.afinidade}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {resultadosFts !== null && (
        <div className="bg-v-surface border border-v-accent-dim/70 rounded-lg p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-serif-vitral text-v-accent">
              Resultados SQLite FTS5 ({resultadosFts.length})
            </span>
            <button
              type="button"
              onClick={() => setResultadosFts(null)}
              className="vitral-focus text-v-dim hover:text-v-ivory"
            >
              Limpar busca profunda
            </button>
          </div>
          {resultadosFts.length === 0 ? (
            <div className="text-v-dim">Nenhum trecho encontrado no conteúdo indexado.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {resultadosFts.map(r => (
                <button
                  key={`fts-${r.id}`}
                  type="button"
                  onClick={() => setSelecionadoId(r.id)}
                  className="vitral-focus text-left p-2.5 rounded border border-v-subtle bg-v-card hover:border-v-accent-dim space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-v-ivory truncate">{r.titulo}</span>
                    <span className="font-mono-vitral text-[10px] text-v-accent shrink-0">
                      score {r.score}
                    </span>
                  </div>
                  <div className="font-mono-vitral text-[10px] text-v-dim truncate">{r.caminhoRelativo}</div>
                  {r.trecho && <div className="text-[11px] text-v-muted line-clamp-2">{r.trecho}</div>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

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
          {modoVisualizacao === 'grafo' ? (
            <div className="lg:col-span-5 bg-v-surface border border-v-subtle rounded-lg overflow-hidden flex flex-col max-h-[75vh]">
              <div className="px-3.5 py-2.5 border-b border-v-subtle bg-v-card flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-serif-vitral text-v-accent truncate">
                    Rede de Notas ({grafoCalculado.nos.length})
                  </span>
                  <span className="font-mono-vitral text-[11px] text-v-dim shrink-0">
                    {grafoCalculado.arestas.length} links
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSoConectadosGrafo(v => !v)}
                  className="vitral-focus px-2 py-0.5 rounded border border-v-border bg-v-surface text-[11px] text-v-muted hover:text-v-ivory shrink-0"
                >
                  {soConectadosGrafo ? 'Só em rede' : 'Todas .md'}
                </button>
              </div>
              <div className="flex-1 min-h-[380px] vitral-space-bg relative flex items-center justify-center p-2">
                {grafoCalculado.nos.length === 0 ? (
                  <div className="text-xs text-v-dim text-center p-6">
                    Nenhuma nota Markdown encontrada nesta seleção.
                  </div>
                ) : (
                  <svg
                    viewBox={`0 0 ${grafoCalculado.W} ${grafoCalculado.H}`}
                    className="w-full h-full max-h-[64vh] select-none"
                  >
                    {grafoCalculado.arestas.map((a, idx) => {
                      const p1 = grafoCalculado.pos.get(a.de);
                      const p2 = grafoCalculado.pos.get(a.para);
                      if (!p1 || !p2) return null;
                      const focoId = noHoverGrafo ?? selecionadoId;
                      const ligada = focoId ? a.de === focoId || a.para === focoId : false;
                      const mx = (p1.x + p2.x) / 2;
                      const my = (p1.y + p2.y) / 2 - 14;
                      return (
                        <path
                          key={`ge-${idx}`}
                          d={`M ${p1.x} ${p1.y} Q ${mx} ${my} ${p2.x} ${p2.y}`}
                          fill="none"
                          stroke={ligada ? 'var(--v-temp)' : 'var(--v-border)'}
                          strokeWidth={ligada ? 2 : 1.2}
                          strokeOpacity={focoId && !ligada ? 0.2 : ligada ? 0.92 : 0.55}
                        />
                      );
                    })}

                    {grafoCalculado.nos.map(doc => {
                      const p = grafoCalculado.pos.get(doc.id);
                      if (!p) return null;
                      const grau = grauPorDocId.get(doc.id) ?? 0;
                      const ativo = doc.id === selecionadoId || doc.id === noHoverGrafo;
                      const conectadoFoco =
                        noHoverGrafo !== null &&
                        grafoCalculado.arestas.some(
                          a =>
                            (a.de === noHoverGrafo && a.para === doc.id) ||
                            (a.para === noHoverGrafo && a.de === doc.id),
                        );
                      const dimmed = noHoverGrafo !== null && !ativo && !conectadoFoco;
                      const raio = Math.min(18, 7 + Math.sqrt(grau) * 3.4);
                      const cor = corNoGrafo(doc);
                      const rotulo = doc.titulo.length > 22 ? `${doc.titulo.slice(0, 20)}…` : doc.titulo;

                      return (
                        <g
                          key={`gn-${doc.id}`}
                          transform={`translate(${p.x}, ${p.y})`}
                          onClick={() => setSelecionadoId(doc.id)}
                          onMouseEnter={() => setNoHoverGrafo(doc.id)}
                          onMouseLeave={() => setNoHoverGrafo(null)}
                          className="cursor-pointer"
                          style={{ opacity: dimmed ? 0.28 : 1, transition: 'opacity 140ms ease' }}
                        >
                          {ativo && <circle r={raio + 5} fill={cor} fillOpacity={0.22} />}
                          <circle
                            r={raio}
                            fill={cor}
                            stroke={ativo ? 'var(--v-ivory)' : 'var(--v-bg)'}
                            strokeWidth={ativo ? 2 : 1.5}
                          />
                          <text
                            y={raio + 13}
                            textAnchor="middle"
                            fill={ativo ? 'var(--v-ivory)' : 'var(--v-muted)'}
                            fontSize="10.5"
                            fontWeight={ativo ? '600' : '400'}
                          >
                            {rotulo}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>
              <div className="px-3.5 py-2 border-t border-v-subtle bg-v-card/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-v-dim">
                <span>Clique em um nó para abrir a nota</span>
                <div className="flex items-center gap-2 font-mono-vitral text-[10px]">
                  <span style={{ color: 'var(--v-gold)' }}>● MOC</span>
                  <span style={{ color: 'var(--v-temp)' }}>● ADR/Mapa</span>
                  <span style={{ color: 'var(--v-ok)' }}>● Contrato</span>
                </div>
              </div>
            </div>
          ) : (
            <aside className="lg:col-span-4 bg-v-surface border border-v-subtle rounded-lg overflow-hidden flex flex-col max-h-[75vh]">
              <div className="px-3.5 py-2.5 border-b border-v-subtle bg-v-card flex items-center justify-between text-xs">
                <span className="font-serif-vitral text-v-accent">Arquivos ({filtrados.length})</span>
                <span className="font-mono-vitral text-v-dim">.md · .html · .png · .json</span>
              </div>
              <div className="flex-1 overflow-y-auto vitral-scroll p-2 space-y-1.5">
                {filtrados.map(d => {
                  const favId = `doc:${d.id}`;
                  const ehFav = Boolean(favoritosIds?.has(favId));
                  const grau = grauPorDocId.get(d.id) ?? 0;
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
                        {grau > 0 && (
                          <span
                            title={`${grau} conexão(ões) na rede`}
                            className="font-mono-vitral text-[10px] px-1.5 py-0.5 rounded v-badge-temp"
                          >
                            ⇄ {grau}
                          </span>
                        )}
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
          )}

          <div
            className={`${
              modoVisualizacao === 'grafo' ? 'lg:col-span-7' : 'lg:col-span-8'
            } bg-v-surface border border-v-subtle rounded-lg overflow-hidden flex flex-col min-h-[55vh] max-h-[75vh]`}
          >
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
                      <div className="space-y-4">
                        <MarkdownViewer conteudo={conteudoTexto} aoAbrirWikilink={abrirWikilink} />
                        {backlinksAtuais.length > 0 && (
                          <div className="pt-3 border-t border-v-subtle space-y-2">
                            <div className="text-[11px] font-mono-vitral uppercase tracking-wider text-v-dim">
                              Citado por ({backlinksAtuais.length} backlink{backlinksAtuais.length > 1 ? 's' : ''})
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {backlinksAtuais.map(bk => (
                                <button
                                  key={`bk-${bk.id}`}
                                  type="button"
                                  onClick={() => setSelecionadoId(bk.id)}
                                  className="vitral-focus px-2.5 py-1 rounded border border-v-border bg-v-card hover:border-v-accent-dim text-xs text-v-ivory"
                                >
                                  ← {bk.titulo}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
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
