import type {
  DetalheOrdem,
  DocumentoItem,
  FavoritoProjeto,
  PreferenciasOperador,
  RadarGitProjeto,
  SnapshotSidecar,
} from './types';

interface WindowSidecarCompat {
  sidecar?: {
    fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  };
  __ANTIGRAVITY_SIDECAR_UI_TOKEN__?: string;
  __ANTIGRAVITY_SIDECAR_CONFIG__?: { token?: string };
  __ANTIGRAVITY_SIDECAR_SEARCH__?: string;
}

function obterTokenSidecar(): string {
  const win = window as unknown as WindowSidecarCompat;
  if (win.__ANTIGRAVITY_SIDECAR_CONFIG__?.token) {
    return win.__ANTIGRAVITY_SIDECAR_CONFIG__.token;
  }
  if (win.__ANTIGRAVITY_SIDECAR_UI_TOKEN__) {
    return win.__ANTIGRAVITY_SIDECAR_UI_TOKEN__;
  }
  const rawSearch = win.__ANTIGRAVITY_SIDECAR_SEARCH__ || window.location.search || '';
  const search = rawSearch && !rawSearch.startsWith('?') ? `?${rawSearch}` : rawSearch;
  const params = new URLSearchParams(search);
  return params.get('token') ?? '';
}

async function requisitarJson<T>(url: string, init?: RequestInit): Promise<T> {
  const win = window as unknown as WindowSidecarCompat;
  const token = obterTokenSidecar();
  const headers = new Headers(init?.headers ?? {});
  if (!headers.has('content-type') && init?.body) {
    headers.set('content-type', 'application/json');
  }
  if (token) {
    headers.set('x-sidecar-token', token);
  }
  const fetcher = typeof win.sidecar?.fetch === 'function' ? win.sidecar.fetch : fetch;
  const resp = await fetcher(url, { ...init, headers });
  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    throw new Error((errBody as { erro?: string }).erro || `HTTP ${resp.status}`);
  }
  return (await resp.json()) as T;
}

export function resolverCaminhoApi(caminho: string): string {
  const limpo = caminho.replace(/^\.?\//, '');
  if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
    return `/${limpo}`;
  }
  return `./${limpo}`;
}

export function buscarEstado(projetoSlug?: string | null): Promise<SnapshotSidecar> {
  const query = projetoSlug ? `?projeto=${encodeURIComponent(projetoSlug)}` : '';
  return requisitarJson<SnapshotSidecar>(resolverCaminhoApi(`api/estado${query}`));
}

export function detectarPastaApi(caminho: string): Promise<{
  nomeSugerido: string;
  slugSugerido: string;
  repositorios: Array<{ nome: string; caminho: string; branchBase: string }>;
  stacks: string[];
  adaptadorSugerido: string;
}> {
  return requisitarJson(resolverCaminhoApi(`api/detectar?caminho=${encodeURIComponent(caminho)}`));
}

export function selecionarProjetoApi(slug: string): Promise<{ ok: boolean }> {
  return requisitarJson(resolverCaminhoApi('api/projetos/selecionar'), {
    method: 'POST',
    body: JSON.stringify({ slug }),
  });
}

export function anexarProjetoApi(dados: {
  nome: string;
  caminho?: string;
  repositorios?: string[];
  branchBase?: string;
  stacks?: string[];
  modo?: 'hibrido' | 'externo';
  adaptador?: string;
  autonomia?: string;
  nucleosAtivos?: string[];
}): Promise<{ ok: boolean; entrada: { slug: string; nome: string } }> {
  return requisitarJson(resolverCaminhoApi('api/projetos/anexar'), {
    method: 'POST',
    body: JSON.stringify(dados),
  });
}

export function responderAprovacaoApi(
  projeto: string,
  aprId: string,
  decisao: 'aprovada' | 'rejeitada' | 'ajustar',
  nota: string,
): Promise<{ ok: boolean }> {
  return requisitarJson(resolverCaminhoApi('api/aprovacoes/responder'), {
    method: 'POST',
    body: JSON.stringify({ projeto, aprId, decisao, nota }),
  });
}

export function calibrarModeloNoApi(projeto: string, noId: string, modelo: string): Promise<{ ok: boolean }> {
  return requisitarJson(resolverCaminhoApi('api/nos/modelo'), {
    method: 'POST',
    body: JSON.stringify({ projeto, noId, modelo }),
  });
}

export function enviarMuralApi(
  projeto: string,
  assunto: string,
  tipo = 'COORDENACAO',
): Promise<{ ok: boolean }> {
  return requisitarJson(resolverCaminhoApi('api/mural'), {
    method: 'POST',
    body: JSON.stringify({ projeto, de: 'orquestrador', para: 'todos', tipo, assunto }),
  });
}

export function publicarRegraApi(projeto: string, resumo: string): Promise<{ ok: boolean; versao: string }> {
  return requisitarJson(resolverCaminhoApi('api/regras/publicar'), {
    method: 'POST',
    body: JSON.stringify({ projeto, resumo, autor: 'orquestrador' }),
  });
}

export function confirmarSyncApi(
  projeto: string,
  noId = 'todos',
): Promise<{
  ok: boolean;
  versao: string;
  atualizados?: Array<{ id: string; nome: string; de: string; para: string }>;
  atualizadoEm?: string;
}> {
  return requisitarJson(resolverCaminhoApi('api/regras/sync'), {
    method: 'POST',
    body: JSON.stringify({ projeto, noId }),
  });
}

export function buscarDetalheOrdemApi(projeto: string, id: string): Promise<DetalheOrdem> {
  return requisitarJson(
    resolverCaminhoApi(`api/ordem/detalhe?projeto=${encodeURIComponent(projeto)}&id=${encodeURIComponent(id)}`),
  );
}

export function buscarDocumentosApi(projeto: string): Promise<{ documentos: DocumentoItem[] }> {
  return requisitarJson(resolverCaminhoApi(`api/documentos?projeto=${encodeURIComponent(projeto)}`));
}

export function buscarConteudoDocumentoApi(
  projeto: string,
  origemIdx: number,
  arquivo: string,
): Promise<{ tipo: 'markdown' | 'json'; conteudo: string }> {
  return requisitarJson(
    resolverCaminhoApi(
      `api/documento?projeto=${encodeURIComponent(projeto)}&origem=${origemIdx}&arquivo=${encodeURIComponent(arquivo)}`,
    ),
  );
}

export function buscarRadarGitApi(projeto: string, forcar = false): Promise<RadarGitProjeto> {
  const q = forcar ? '&forcar=1' : '';
  return requisitarJson(resolverCaminhoApi(`api/git?projeto=${encodeURIComponent(projeto)}${q}`));
}

export function buscarDiffGitApi(
  projeto: string,
  worktree: string,
  alvo: { arquivo?: string; commit?: string },
): Promise<{ titulo: string; diff: string }> {
  const params = new URLSearchParams({ projeto, worktree });
  if (alvo.arquivo) params.set('arquivo', alvo.arquivo);
  if (alvo.commit) params.set('commit', alvo.commit);
  return requisitarJson(resolverCaminhoApi(`api/git/diff?${params.toString()}`));
}

export function vincularFontesApi(dados: {
  projeto: string;
  pastaFederacao?: string;
  pastaEvidencias?: string;
  pastasDocumentos?: string[];
}): Promise<{ ok: boolean }> {
  return requisitarJson(resolverCaminhoApi('api/projetos/vincular'), {
    method: 'POST',
    body: JSON.stringify(dados),
  });
}

export function alternarFavoritoApi(
  projeto: string,
  item: Omit<FavoritoProjeto, 'criadoEm'>,
): Promise<{ ok: boolean; preferencias: PreferenciasOperador }> {
  return requisitarJson(resolverCaminhoApi('api/preferencias/favorito'), {
    method: 'POST',
    body: JSON.stringify({ projeto, item }),
  });
}

export function alternarOrdemRevisadaApi(
  projeto: string,
  ordemId: string,
  revisada?: boolean,
): Promise<{ ok: boolean; preferencias: PreferenciasOperador }> {
  return requisitarJson(resolverCaminhoApi('api/preferencias/revisada'), {
    method: 'POST',
    body: JSON.stringify({ projeto, ordemId, revisada }),
  });
}

export const MODELOS_DISPONIVEIS = [
  { id: 'Hydrogen', label: 'Hydrogen', cost: '$' },
  { id: 'Carbon High', label: 'Carbon High', cost: '$$' },
  { id: 'Neon Medium', label: 'Neon Medium', cost: '$$' },
  { id: 'Neon High', label: 'Neon High', cost: '$$$' },
];
