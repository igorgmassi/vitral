export type ModoManifesto = 'hibrido' | 'externo';

export type TipoAdaptadorBoard = 'local-markdown' | 'github' | 'azure-devops' | 'jira' | 'linear';

export type PoliticaAutonomia = 'local-apenas' | 'pr-assistido';

export type Complexidade = 'baixa' | 'media' | 'alta';

export type NivelEsforco = 'low' | 'medium' | 'high' | 'xhigh';

export interface PerfilEsforcoCustom {
  id: string;
  nome: string;
  descricao: string;
  porNo: Record<string, string>;
  porWorker?: Record<string, string>;
}

export type EstadoOrdem =
  | 'rascunho'
  | 'despachada'
  | 'aceita'
  | 'em_andamento'
  | 'em_revisao'
  | 'bloqueada'
  | 'concluida'
  | 'cancelada';

export type TipoAprovacao = 'MERGE' | 'ARQUITETURA' | 'RELEASE' | 'PRODUTO' | 'INFRA' | 'OUTRO';

export type StatusAprovacao = 'pendente' | 'aprovada' | 'rejeitada' | 'ajustar';

export type TipoMensagemMural = 'ORDEM' | 'APROVACAO' | 'REGRA' | 'COORDENACAO' | 'HANDOFF' | 'CONTEXTO';

export type TipoNoEquipe = 'orquestrador' | 'time' | 'nucleo' | 'temporario';

export type EstadoExecucaoNo = 'RUNNING' | 'IDLE' | 'BLOCKED' | 'OFFLINE';

export interface RepositorioManifesto {
  nome: string;
  caminho: string;
  branchBase: string;
  remoto?: string;
}

export interface FontesExternasProjeto {
  pastaFederacao?: string;
  pastaEvidencias?: string;
  pastasDocumentos?: string[];
  pastaObsidian?: string;
  arquivoEstadoObsidian?: string;
  linksObsidian?: string[];
}

export interface ProjetoManifesto {
  schema: 'vitral.projeto/v1';
  projeto: {
    nome: string;
    slug: string;
    stacks: string[];
    ehCore?: boolean;
  };
  repositorios: RepositorioManifesto[];
  equipe: {
    orquestrador: boolean;
    timesPadrao: number;
    nucleosAtivos: string[];
    integrarSwarmNativo: boolean;
  };
  board: {
    adaptador: TipoAdaptadorBoard;
    origem?: string;
  };
  politica: {
    autonomia: PoliticaAutonomia;
    exigirAprParaMerge: boolean;
    exigirEvidenciaVisual: boolean;
    regrasExtras: string[];
  };
  fontesExternas?: FontesExternasProjeto;
}

export interface EntradaIndiceProjeto {
  slug: string;
  nome: string;
  caminhoRaiz: string;
  modoManifesto: ModoManifesto;
  caminhoManifesto: string;
  adaptador: TipoAdaptadorBoard;
  autonomia: PoliticaAutonomia;
  repositorios: string[];
  ehCore?: boolean;
  anexadoEm: string;
  atualizadoEm: string;
}

export interface IndiceProjetos {
  versao: string;
  projetoAtivo: string | null;
  projetos: EntradaIndiceProjeto[];
}

export interface ConfiguracaoGlobalVitral {
  portaSidecar: number;
  alertaSemAtualizacaoMinutos: number;
}

export interface PassoConversaRecente {
  hora: string;
  tipo: 'foco' | 'ferramenta' | 'resposta';
  texto: string;
  tokens?: number;
}

export interface ConsumoTokensNo {
  entradaTotal: number;
  saidaTotal: number;
  cacheLeituraTotal: number;
  turnosTotal: number;
  entradaHoje: number;
  saidaHoje: number;
  cacheLeituraHoje: number;
  turnosHoje: number;
  taxaCachePct: number;
}

export interface FavoritoProjeto {
  id: string;
  tipo: 'documento' | 'ordem' | 'repositorio';
  titulo: string;
  subtitulo?: string;
  alvo: string;
  origemIdx?: number;
  criadoEm: string;
}

export interface PreferenciasOperador {
  favoritos: FavoritoProjeto[];
  ordensRevisadas: Record<string, string>;
  perfilEsforcoAtivo?: string;
  esforcoWorkers?: Record<string, string>;
  perfisCustom?: PerfilEsforcoCustom[];
}

export interface SubagenteConversa {
  conversationId: string;
  parentConversationId: string;
  nome: string;
  tipoAgente: string;
  estado: 'RUNNING' | 'IDLE' | 'KILLED';
  modelo?: string;
  atividadeAtual?: string;
  ultimaAtividade: string;
  nestingDepth?: number;
}

export interface NoEquipe {
  id: string;
  tipo: TipoNoEquipe;
  nome: string;
  papel: string;
  prefixoWorktree: string;
  estado: EstadoExecucaoNo;
  modelo: string;
  modeloDetectado?: string;
  esforco?: NivelEsforco;
  divergenciaModelo?: boolean;
  complexidade: Complexidade;
  ordemAtual: string | null;
  faseAtual: string;
  worktree: string;
  syncRegras: string;
  conversationId: string;
  swarmId: string | null;
  resumo: string;
  ultimaAtividade: string;
  temporario?: boolean;
  origemDescoberta?: 'registro' | 'antigravity' | 'claude-code';
  atividadeAtual?: string;
  tituloConversa?: string;
  fonteEstadoVivo?: 'conversa' | 'swarm' | 'transcript' | 'registro';
  tokens?: ConsumoTokensNo;
  ultimosPassos?: PassoConversaRecente[];
  subagentes?: SubagenteConversa[];
}

export interface RegistroTimes {
  versaoProtocolo: string;
  ultimaVersaoRegras: string;
  nos: NoEquipe[];
}

export interface Ordem {
  id: string;
  titulo: string;
  timeId: string;
  status: EstadoOrdem;
  etapa: number;
  complexidade: Complexidade;
  repositorios: string[];
  dependencias: string[];
  branch: string;
  worktree: string;
  pr: string;
  testes: string;
  colisaoCom: string | null;
  colisaoMitigada: boolean;
  notaStatus: string;
  escopo: string;
  arquivo: string;
  criadaEm: string;
  atualizadaEm: string;
  historico: string[];
  referenciaBoard?: string;
  ultimoHeartbeat?: string;
  metricas?: TelemetriaOrdem;
}

export interface TelemetriaOrdem {
  duracaoMinutos?: number;
  rodadasReview?: number;
  arquivosAlterados?: number;
  testesPassaram?: number;
  modeloUsado?: string;
}

export type ModoTransporte = 'antigravity' | 'claude-teams' | 'fs-watch';

export interface EnvelopeTransporte {
  id: string;
  transporte: ModoTransporte;
  de: string;
  para: string;
  tipo: string;
  assunto: string;
  corpo: string;
  conversationId?: string;
  metadados?: Record<string, unknown>;
  criadoEm: string;
  lido: boolean;
}

export interface DiagnosticoWatchdog {
  codigo:
    | 'OK'
    | 'NUDGE_RECOMENDADO'
    | 'RENOVAR_SESSAO'
    | 'SYNC_ATRASADO'
    | 'COLISAO_EXTERNA'
    | 'APROVACAO_PENDENTE';
  alvo: string;
  detalhe: string;
  acaoRecomendada: string;
}

export interface ItemGcWorktree {
  worktree: string;
  caminho: string;
  repositorio: string;
  classificacao: 'EFEMERO_REMOVIVEL' | 'MESCLADO_REMOVIVEL' | 'ATIVO_MANTER';
  motivo: string;
  commitsAFrente: number;
  sujo: boolean;
  removido: boolean;
}

export interface IndiceOrdens {
  ordens: Ordem[];
}

export interface Aprovacao {
  id: string;
  tipo: TipoAprovacao;
  timeId: string;
  ordemId: string | null;
  titulo: string;
  detalhes: string;
  impacto: string;
  recomendacao: string;
  status: StatusAprovacao;
  decisaoUsuario: string;
  criadaEm: string;
  resolvidaEm: string | null;
}

export interface IndiceAprovacoes {
  aprovacoes: Aprovacao[];
}

export interface MensagemMural {
  id: string;
  hora: string;
  criadaEm: string;
  de: string;
  para: string;
  tipo: TipoMensagemMural;
  assunto: string;
  corpo: string;
  arquivo: string;
}

export interface EntradaChangelog {
  versao: string;
  data: string;
  autor: string;
  resumo: string;
}

export interface EvidenciaItem {
  id: string;
  arquivo: string;
  titulo: string;
  tipo: 'imagem' | 'svg';
  tamanhoBytes: number;
  atualizadaEm: string;
  grupo?: string;
}

export type EstadoWorkerSwarm = 'working' | 'waiting' | 'stopped' | 'killed';

export interface SwarmWorker {
  id: string;
  papel: string;
  estado: EstadoWorkerSwarm;
  workspace: string;
  modelo: string;
  modeloCurto?: string;
  foco: string;
  conversationId: string;
  ultimaAtividade: string;
}

export interface SwarmGrupo {
  nome: string;
  feito: number;
  total: number;
}

export interface SwarmMensagem {
  id: string;
  hora: string;
  de: string;
  para: string;
  texto: string;
}

export interface SwarmEnxame {
  id: string;
  titulo: string;
  objetivo: string;
  situacao: 'ativo' | 'aguardando' | 'encerrado';
  projetoSlug?: string | null;
  timeIdVinculado: string | null;
  ordemIdVinculada: string | null;
  atualizadoEm: string;
  grupos: SwarmGrupo[];
  workers: SwarmWorker[];
  quadro: SwarmMensagem[];
}

export interface AmbienteLocalStatus {
  nome: string;
  status: 'saudavel' | 'atencao' | 'desligado';
  detalhe: string;
}

export interface DocumentoItem {
  id: string;
  origemIdx: number;
  caminhoRelativo: string;
  nome: string;
  titulo: string;
  extensao: '.md' | '.html' | '.png' | '.jpg' | '.jpeg' | '.webp' | '.svg' | '.json';
  categoria: 'contrato' | 'pendencia' | 'mapa' | 'checkpoint' | 'documento';
  tamanhoBytes: number;
  atualizadoEm: string;
  linksInternos?: string[];
  tags?: string[];
}

export interface NoGrafoConhecimento {
  id: string;
  origemIdx: number;
  caminhoRelativo: string;
  titulo: string;
  categoria: DocumentoItem['categoria'];
  linksInternos: string[];
  tags: string[];
}

export interface ResultadoBuscaMemoria {
  id: string;
  origemIdx: number;
  caminhoRelativo: string;
  titulo: string;
  categoria: string;
  tags: string[];
  linksInternos: string[];
  trecho: string;
  score: number;
  pesoTemporal: number;
  atualizadoEm: string;
}

export interface SugestaoConexaoMemoria {
  origemId: string;
  origemTitulo: string;
  destinoId: string;
  destinoTitulo: string;
  termosComuns: string[];
  afinidade: number;
}

export interface ContextPackResultado {
  projeto: string;
  ordemId: string | null;
  consulta: string;
  tokensEstimados: number;
  documentos: ResultadoBuscaMemoria[];
  conexoesSugeridas: SugestaoConexaoMemoria[];
  regrasVigente: string;
  resumoTexto: string;
}

export interface ResumoIndiceMemoria {
  projeto: string;
  caminhoDb: string;
  totalDocumentos: number;
  reindexados: number;
  removidos: number;
  comVetores: number;
  ultimaIndexacao: string;
}

export interface ItemFinOpsNo {
  id: string;
  nome: string;
  tipo: TipoNoEquipe;
  modelo: string;
  turnos: number;
  entrada: number;
  saida: number;
  cache: number;
  taxaCachePct: number;
  custoEstimadoUsd: number;
  economiaCacheUsd: number;
}

export interface ItemFinOpsOrdem {
  ordemId: string;
  titulo: string;
  timeId: string;
  status: string;
  complexidade: string;
  modelo: string;
  duracaoMinutos: number | null;
  rodadasReview: number | null;
  arquivosAlterados: number | null;
  testesPassaram: number | null;
  custoEstimadoUsd: number;
}

export interface SpanOtelGenAi {
  traceId: string;
  spanId: string;
  name: string;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: Record<string, string | number | boolean>;
}

export interface RelatorioFinOps {
  projeto: string;
  geradoEm: string;
  totalTokensEntrada: number;
  totalTokensSaida: number;
  totalTokensCache: number;
  taxaCacheMediaPct: number;
  custoTotalEstimadoUsd: number;
  economiaCacheEstimadaUsd: number;
  porNo: ItemFinOpsNo[];
  porOrdem: ItemFinOpsOrdem[];
  recomendacoes: string[];
  spansOtel: SpanOtelGenAi[];
}

export interface EventoReplay {
  id: string;
  criadoEm: string;
  tipo: 'ordem' | 'aprovacao' | 'mural' | 'regra' | 'no';
  alvo: string;
  noId?: string;
  resumo: string;
  detalhe?: string;
}

export interface CommitGitResumo {
  hash: string;
  autor: string;
  data: string;
  mensagem: string;
}

export interface ArquivoGitAlterado {
  status: string;
  caminho: string;
}

export interface WorktreeGitResumo {
  caminho: string;
  branch: string;
  ahead: number;
  behind: number;
  alterados: ArquivoGitAlterado[];
  commits: CommitGitResumo[];
  commitsAtrasBase?: number;
  commitsAFrenteBase?: number;
  colisoesExternas?: string[];
  nivelRisco?: 'OK' | 'DRIFT' | 'COLISAO_EXTERNA';
}

export interface RepositorioGitRadar {
  nome: string;
  caminho: string;
  branchBase: string;
  branchAtual: string;
  worktrees: WorktreeGitResumo[];
  erro?: string;
}

export interface RadarGitProjeto {
  projeto: string;
  geradoEm: string;
  repositorios: RepositorioGitRadar[];
}

export interface EventoTimeline {
  id: string;
  tipo: 'ordem' | 'evidencia' | 'mural' | 'regra' | 'aprovacao';
  data: string;
  titulo: string;
  detalhe: string;
  refId: string;
}

export interface MetricasFluxo {
  totalOrdens: number;
  porStatus: Record<string, number>;
  porComplexidade: Record<string, number>;
  porTime: Record<string, number>;
  porRepositorio: Array<{ repositorio: string; total: number }>;
}

export interface EstadoProjetoCompleto {
  manifesto: ProjetoManifesto;
  registro: RegistroTimes;
  ordens: Ordem[];
  aprovacoes: Aprovacao[];
  mural: MensagemMural[];
  changelog: EntradaChangelog[];
  evidencias: EvidenciaItem[];
  ambientes: AmbienteLocalStatus[];
  alertas: string[];
  timeline?: EventoTimeline[];
  metricas?: MetricasFluxo;
  preferencias?: PreferenciasOperador;
  grafoConhecimento?: NoGrafoConhecimento[];
}
