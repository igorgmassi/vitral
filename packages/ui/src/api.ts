import type {
  ConfigPushPublica,
  ContextPackResultado,
  DetalheOrdem,
  DocumentoItem,
  EventoReplay,
  FavoritoProjeto,
  PainelCoreConsolidado,
  PreferenciasOperador,
  RadarGitProjeto,
  RelatorioFinOps,
  ResultadoBuscaMemoria,
  ResumoIndiceMemoria,
  SessaoTmuxInfo,
  SnapshotSidecar,
  SugestaoConexaoMemoria,
} from './types';

const CHAVE_TOKEN_DISPOSITIVO = 'vitral.device.token';

export function obterTokenDispositivoLocal(): string {
  try {
    return localStorage.getItem(CHAVE_TOKEN_DISPOSITIVO) ?? '';
  } catch {
    return '';
  }
}

export function salvarTokenDispositivoLocal(token: string): void {
  try {
    const limpo = token.trim();
    if (limpo) localStorage.setItem(CHAVE_TOKEN_DISPOSITIVO, limpo);
    else localStorage.removeItem(CHAVE_TOKEN_DISPOSITIVO);
  } catch {
  }
}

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
  const deviceToken = obterTokenDispositivoLocal();
  if (deviceToken) {
    headers.set('x-vitral-device-token', deviceToken);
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

export function sincronizarObsidianApi(
  projeto?: string,
  todos = false,
): Promise<{ ok: boolean; resultados: Array<{ sincronizado: boolean; slug: string; caminho?: string; motivo?: string }> }> {
  return requisitarJson(resolverCaminhoApi('api/obsidian/sincronizar'), {
    method: 'POST',
    body: JSON.stringify({ ...(projeto ? { projeto } : {}), ...(todos ? { todos: true } : {}) }),
  });
}

export function propagarDoCoreApi(dados: {
  projetoCore?: string;
  destinos?: string[];
  assunto: string;
  corpo?: string;
  tipo?: 'REGRA' | 'COORDENACAO';
  publicarRegra?: boolean;
}): Promise<{
  ok: boolean;
  projetoCore: string;
  totalDestinos: number;
  publicarRegra: boolean;
  entregas: Array<{ slug: string; mensagemId: string; versaoRegra?: string }>;
  auditoriaCoreId: string;
}> {
  return requisitarJson(resolverCaminhoApi('api/core/propagar'), {
    method: 'POST',
    body: JSON.stringify(dados),
  });
}

export function buscarPainelCoreApi(projetoCore?: string): Promise<PainelCoreConsolidado> {
  const q = projetoCore ? `?projeto=${encodeURIComponent(projetoCore)}` : '';
  return requisitarJson(resolverCaminhoApi(`api/core/painel${q}`));
}

export function confirmarSyncSateliteCoreApi(
  projeto: string,
  noId = 'todos',
): Promise<{
  ok: boolean;
  versao: string;
  atualizados?: Array<{ id: string; nome: string; de: string; para: string }>;
}> {
  return requisitarJson(resolverCaminhoApi('api/core/sync-satelite'), {
    method: 'POST',
    body: JSON.stringify({ projeto, noId }),
  });
}

export function buscarMemoriaApi(
  projeto: string,
  q: string,
  limite = 10,
): Promise<{ projeto: string; consulta: string; resultados: ResultadoBuscaMemoria[] }> {
  return requisitarJson(
    resolverCaminhoApi(
      `api/memoria/buscar?projeto=${encodeURIComponent(projeto)}&q=${encodeURIComponent(q)}&limite=${limite}`,
    ),
  );
}

export function obterContextPackApi(
  projeto: string,
  opcoes?: { ordem?: string; q?: string; tokens?: number },
): Promise<ContextPackResultado> {
  const params = new URLSearchParams({ projeto });
  if (opcoes?.ordem) params.set('ordem', opcoes.ordem);
  if (opcoes?.q) params.set('q', opcoes.q);
  if (opcoes?.tokens) params.set('tokens', String(opcoes.tokens));
  return requisitarJson(resolverCaminhoApi(`api/memoria/context-pack?${params.toString()}`));
}

export function buscarSugestoesMemoriaApi(
  projeto: string,
): Promise<{ projeto: string; sugestoes: SugestaoConexaoMemoria[] }> {
  return requisitarJson(resolverCaminhoApi(`api/memoria/sugestoes?projeto=${encodeURIComponent(projeto)}`));
}

export function reindexarMemoriaApi(projeto: string): Promise<{ ok: boolean; resumo: ResumoIndiceMemoria }> {
  return requisitarJson(resolverCaminhoApi('api/memoria/reindexar'), {
    method: 'POST',
    body: JSON.stringify({ projeto }),
  });
}

export function buscarStatusAuthApi(): Promise<{
  remoto: boolean;
  autenticado: boolean;
  tailscaleServeCmd: string;
}> {
  return requisitarJson(resolverCaminhoApi('api/auth/status'));
}

export function verificarTokenDispositivoApi(): Promise<{
  ok: boolean;
  remoto: boolean;
  autenticado: boolean;
}> {
  return requisitarJson(resolverCaminhoApi('api/auth/verificar'), {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function buscarConfigPushApi(): Promise<ConfigPushPublica> {
  return requisitarJson(resolverCaminhoApi('api/push/config'));
}

export function salvarConfigPushApi(dados: {
  habilitado?: boolean;
  webhookNtfyUrl?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
}): Promise<{ ok: boolean; config: ConfigPushPublica }> {
  return requisitarJson(resolverCaminhoApi('api/push/config'), {
    method: 'POST',
    body: JSON.stringify(dados),
  });
}

export function registrarSubscricaoPushApi(sub: {
  endpoint: string;
  keys?: Record<string, string>;
}): Promise<{ ok: boolean; config: ConfigPushPublica }> {
  return requisitarJson(resolverCaminhoApi('api/push/subscrever'), {
    method: 'POST',
    body: JSON.stringify(sub),
  });
}

export function testarPushApi(): Promise<{ ok: boolean; enviados: string[] }> {
  return requisitarJson(resolverCaminhoApi('api/push/testar'), {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function buscarFinOpsApi(projeto: string): Promise<RelatorioFinOps> {
  return requisitarJson(resolverCaminhoApi(`api/finops?projeto=${encodeURIComponent(projeto)}`));
}

export function buscarOtlpFinOpsApi(projeto: string): Promise<Record<string, unknown>> {
  return requisitarJson(resolverCaminhoApi(`api/finops/otel?projeto=${encodeURIComponent(projeto)}`));
}

export function buscarReplayApi(
  projeto: string,
  limite = 200,
): Promise<{ projeto: string; eventos: EventoReplay[] }> {
  return requisitarJson(
    resolverCaminhoApi(`api/replay?projeto=${encodeURIComponent(projeto)}&limite=${limite}`),
  );
}

export function listarSessoesTmuxApi(): Promise<{
  disponivel: boolean;
  binario: string;
  versao: string;
  sessoes: SessaoTmuxInfo[];
}> {
  return requisitarJson(resolverCaminhoApi('api/terminal/sessoes'));
}

export function capturarPainelTmuxApi(
  sessao: string,
  linhas = 160,
): Promise<{ sessao: string; conteudo: string; capturadoEm: string }> {
  return requisitarJson(
    resolverCaminhoApi(`api/terminal/capturar?sessao=${encodeURIComponent(sessao)}&linhas=${linhas}`),
  );
}

export function criarSessaoTmuxApi(
  nome: string,
  cwd?: string,
): Promise<{ ok: boolean; nome: string; cwd: string }> {
  return requisitarJson(resolverCaminhoApi('api/terminal/criar'), {
    method: 'POST',
    body: JSON.stringify({ nome, ...(cwd ? { cwd } : {}) }),
  });
}

export function enviarParaTmuxApi(
  sessao: string,
  dados: { texto?: string; teclaEspecial?: string; enviarEnter?: boolean },
): Promise<{ ok: boolean }> {
  return requisitarJson(resolverCaminhoApi('api/terminal/enviar'), {
    method: 'POST',
    body: JSON.stringify({ sessao, ...dados }),
  });
}

export function encerrarSessaoTmuxApi(sessao: string): Promise<{ ok: boolean }> {
  return requisitarJson(resolverCaminhoApi('api/terminal/encerrar'), {
    method: 'POST',
    body: JSON.stringify({ sessao }),
  });
}

export type ModoComandoMobile = 'mural' | 'ordem' | 'tmux' | 'conversa';

export interface StatusComandoMobile {
  tmuxDisponivel: boolean;
  sessoesTmux: SessaoTmuxInfo[];
  antigravityCreateDisponivel: boolean;
  claudeCliDisponivel: boolean;
  projetosDisponiveis: Array<{
    slug: string;
    nome: string;
    ehCore: boolean;
    repositorios: string[];
  }>;
}

export interface ResultadoDespachoOrdem {
  ok: true;
  projetoSlug: string;
  ordem: {
    id: string;
    titulo: string;
    timeId: string;
    status: string;
    complexidade: string;
  };
}

export interface ResultadoComandoMobile {
  ok: true;
  modo: ModoComandoMobile;
  projetoSlug: string;
  resumo: string;
  mensagemId?: string;
  propagado?: boolean;
  propagacaoId?: string;
  totalDestinos?: number;
  ordemId?: string;
  sessao?: string;
  sessaoCriada?: boolean;
  conversaCriada?: boolean;
  conversationId?: string;
  contextPackIncluido?: boolean;
  aviso?: string;
}

export function obterStatusComandoMobileApi(): Promise<StatusComandoMobile> {
  return requisitarJson(resolverCaminhoApi('api/comando-mobile/status'));
}

export function despacharOrdemApi(dados: {
  projetoSlug?: string;
  titulo: string;
  para?: string;
  repositorios?: string[];
  complexidade?: 'baixa' | 'media' | 'alta';
  prioridade?: string;
  descricao?: string;
  forcar?: boolean;
}): Promise<ResultadoDespachoOrdem> {
  return requisitarJson(resolverCaminhoApi('api/ordens/despachar'), {
    method: 'POST',
    body: JSON.stringify(dados),
  });
}

export function enviarComandoMobileApi(dados: {
  modo: ModoComandoMobile;
  projetoSlug?: string;
  titulo?: string;
  comando: string;
  para?: string;
  complexidade?: 'baixa' | 'media' | 'alta';
  incluirContextPack?: boolean;
  sessaoTmux?: string;
  enviarEnter?: boolean;
}): Promise<ResultadoComandoMobile> {
  return requisitarJson(resolverCaminhoApi('api/comando-mobile'), {
    method: 'POST',
    body: JSON.stringify(dados),
  });
}

export interface FamiliaModeloInfo {
  id: 'Hydrogen' | 'Carbon' | 'Neon';
  label: string;
  cost: '$' | '$$' | '$$$';
  descricao: string;
}

export interface NivelEsforcoInfo {
  id: 'low' | 'medium' | 'high' | 'xhigh';
  label: 'Low' | 'Medium' | 'High' | 'XHigh';
}

export const FAMILIAS_MODELO: FamiliaModeloInfo[] = [
  { id: 'Hydrogen', label: 'Hydrogen', cost: '$', descricao: 'Rápido e econômico' },
  { id: 'Carbon', label: 'Carbon', cost: '$$', descricao: 'Equilibrado para entregas' },
  { id: 'Neon', label: 'Neon', cost: '$$$', descricao: 'Máximo raciocínio' },
];

export const NIVEIS_ESFORCO: NivelEsforcoInfo[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'xhigh', label: 'XHigh' },
];

export const MODELOS_DISPONIVEIS = [
  { id: 'Hydrogen Low', label: 'Hydrogen Low', cost: '$' },
  { id: 'Hydrogen Medium', label: 'Hydrogen Medium', cost: '$' },
  { id: 'Hydrogen High', label: 'Hydrogen High', cost: '$' },
  { id: 'Hydrogen XHigh', label: 'Hydrogen XHigh', cost: '$' },
  { id: 'Carbon Low', label: 'Carbon Low', cost: '$$' },
  { id: 'Carbon Medium', label: 'Carbon Medium', cost: '$$' },
  { id: 'Carbon High', label: 'Carbon High', cost: '$$' },
  { id: 'Neon Medium', label: 'Neon Medium', cost: '$$$' },
  { id: 'Neon High', label: 'Neon High', cost: '$$$' },
  { id: 'Neon XHigh', label: 'Neon XHigh', cost: '$$$' },
];

export function montarNomeModelo(familia: FamiliaModeloInfo['id'], esforco: NivelEsforcoInfo['label']): string {
  return `${familia} ${esforco}`;
}

export function parsearModeloEsforco(modelo: string): {
  familia: FamiliaModeloInfo['id'];
  esforco: NivelEsforcoInfo['label'];
  curto: string;
} {
  const bruto = String(modelo ?? '').trim().toLowerCase().replace(/^gemini-4-/, '').replace(/-tiered\b/, '');
  let familia: FamiliaModeloInfo['id'] = 'Carbon';
  if (bruto.includes('hydrogen') || bruto.includes('flash')) familia = 'Hydrogen';
  else if (bruto.includes('neon') || bruto.includes('pro')) familia = 'Neon';

  let esforco: NivelEsforcoInfo['label'] = 'Medium';
  if (bruto.includes('xhigh')) esforco = 'XHigh';
  else if (bruto.includes('high')) esforco = 'High';
  else if (bruto.includes('low') || bruto.includes('lite')) esforco = 'Low';

  return { familia, esforco, curto: `${familia} ${esforco}` };
}

export interface PerfilEsforcoPadrao {
  id: string;
  nome: string;
  descricao: string;
  orquestrador: string;
  time: string;
  nucleoRapido: string;
  nucleoAnalitico: string;
  workers: Record<string, string>;
}

export const PERFIS_ESFORCO_PADRAO: PerfilEsforcoPadrao[] = [
  {
    id: 'economico',
    nome: 'Econômico',
    descricao: 'Economia máxima de cota: execução leve nos times e Neon apenas no Orquestrador/Revisão.',
    orquestrador: 'Carbon High',
    time: 'Hydrogen Medium',
    nucleoRapido: 'Hydrogen Low',
    nucleoAnalitico: 'Hydrogen High',
    workers: {
      planejador: 'Carbon Medium',
      desenvolvedor: 'Hydrogen Medium',
      'dev-backend': 'Hydrogen Medium',
      'dev-flutter': 'Hydrogen Medium',
      'dev-pgcd': 'Hydrogen Medium',
      revisor: 'Carbon High',
      review: 'Carbon High',
      devops: 'Hydrogen Low',
      'especialista-banco': 'Carbon Medium',
      'tech-lead': 'Carbon High',
    },
  },
  {
    id: 'balanceado',
    nome: 'Balanceado (Recomendado)',
    descricao: 'Custo/eficácia ideal: Neon no planejamento e revisão, Carbon High nos devs e Hydrogen nos ops.',
    orquestrador: 'Neon Medium',
    time: 'Carbon High',
    nucleoRapido: 'Hydrogen High',
    nucleoAnalitico: 'Neon Medium',
    workers: {
      planejador: 'Neon High',
      desenvolvedor: 'Carbon High',
      'dev-backend': 'Carbon High',
      'dev-flutter': 'Carbon High',
      'dev-pgcd': 'Carbon High',
      revisor: 'Neon High',
      review: 'Neon High',
      devops: 'Carbon Medium',
      'especialista-banco': 'Neon High',
      'tech-lead': 'Neon High',
    },
  },
  {
    id: 'alta-precisao',
    nome: 'Alta Precisão',
    descricao: 'Para features complexas, arquitetura ou bugs críticos: Neon High em planejamento, revisão e banco.',
    orquestrador: 'Neon High',
    time: 'Neon Medium',
    nucleoRapido: 'Carbon Medium',
    nucleoAnalitico: 'Neon High',
    workers: {
      planejador: 'Neon High',
      desenvolvedor: 'Neon Medium',
      'dev-backend': 'Neon Medium',
      'dev-flutter': 'Neon Medium',
      'dev-pgcd': 'Neon Medium',
      revisor: 'Neon XHigh',
      review: 'Neon XHigh',
      devops: 'Carbon High',
      'especialista-banco': 'Neon High',
      'tech-lead': 'Neon XHigh',
    },
  },
  {
    id: 'turbo-maximo',
    nome: 'Turbo Máximo',
    descricao: 'Raciocínio máximo (Neon High / XHigh) em toda a cadeia sem restrição de cota.',
    orquestrador: 'Neon XHigh',
    time: 'Neon High',
    nucleoRapido: 'Carbon High',
    nucleoAnalitico: 'Neon XHigh',
    workers: {
      planejador: 'Neon XHigh',
      desenvolvedor: 'Neon High',
      'dev-backend': 'Neon High',
      'dev-flutter': 'Neon High',
      'dev-pgcd': 'Neon High',
      revisor: 'Neon XHigh',
      review: 'Neon XHigh',
      devops: 'Carbon High',
      'especialista-banco': 'Neon XHigh',
      'tech-lead': 'Neon XHigh',
    },
  },
];

export function calibrarEsforcoLoteApi(dados: {
  projeto: string;
  perfilId?: string;
  alteracoesNos: Array<{ noId: string; modelo: string }>;
  esforcoWorkers?: Record<string, string>;
  publicarNoMural?: boolean;
  perfisCustom?: PreferenciasOperador['perfisCustom'];
}): Promise<{
  ok: boolean;
  atualizados: Array<{ id: string; nome: string; de: string; para: string }>;
  preferencias: PreferenciasOperador;
  mensagemMuralId?: string;
}> {
  return requisitarJson(resolverCaminhoApi('api/nos/esforco-lote'), {
    method: 'POST',
    body: JSON.stringify(dados),
  });
}
