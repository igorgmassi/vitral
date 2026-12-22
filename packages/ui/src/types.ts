export type VisaoAtiva =
  | 'torre'
  | 'ordens'
  | 'revisao'
  | 'aprovacoes'
  | 'evidencias'
  | 'mural'
  | 'swarm'
  | 'git'
  | 'biblioteca'
  | 'finops';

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

export type NivelEsforco = 'low' | 'medium' | 'high' | 'xhigh';

export interface PerfilEsforcoCustom {
  id: string;
  nome: string;
  descricao: string;
  porNo: Record<string, string>;
  porWorker?: Record<string, string>;
}

export interface PreferenciasOperador {
  favoritos: FavoritoProjeto[];
  ordensRevisadas: Record<string, string>;
  perfilEsforcoAtivo?: string;
  esforcoWorkers?: Record<string, string>;
  perfisCustom?: PerfilEsforcoCustom[];
}

export interface EntradaIndiceProjeto {
  slug: string;
  nome: string;
  caminhoRaiz: string;
  modoManifesto: 'hibrido' | 'externo';
  caminhoManifesto: string;
  adaptador: string;
  autonomia: string;
  repositorios: string[];
  ehCore?: boolean;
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
  tipo: 'orquestrador' | 'time' | 'nucleo' | 'temporario';
  nome: string;
  papel: string;
  prefixoWorktree: string;
  estado: 'RUNNING' | 'IDLE' | 'BLOCKED' | 'OFFLINE';
  modelo: string;
  modeloDetectado?: string;
  esforco?: NivelEsforco;
  divergenciaModelo?: boolean;
  complexidade: 'baixa' | 'media' | 'alta';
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

export interface Ordem {
  id: string;
  titulo: string;
  timeId: string;
  status: string;
  etapa: number;
  complexidade: string;
  repositorios: string[];
  branch: string;
  worktree: string;
  pr: string;
  testes: string;
  colisaoCom: string | null;
  colisaoMitigada: boolean;
  notaStatus: string;
  escopo: string;
  atualizadaEm: string;
  historico: string[];
  referenciaBoard?: string;
}

export interface Aprovacao {
  id: string;
  tipo: string;
  timeId: string;
  ordemId: string | null;
  titulo: string;
  detalhes: string;
  impacto: string;
  recomendacao: string;
  status: 'pendente' | 'aprovada' | 'rejeitada' | 'ajustar';
  decisaoUsuario: string;
  criadaEm: string;
}

export interface MensagemMural {
  id: string;
  hora: string;
  de: string;
  para: string;
  tipo: string;
  assunto: string;
  corpo: string;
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

export interface SwarmWorker {
  id: string;
  papel: string;
  estado: 'working' | 'waiting' | 'stopped' | 'killed';
  workspace: string;
  modelo: string;
  modeloCurto?: string;
  foco: string;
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

export interface FontesExternasProjeto {
  pastaFederacao?: string;
  pastaEvidencias?: string;
  pastasDocumentos?: string[];
  pastaObsidian?: string;
  arquivoEstadoObsidian?: string;
  linksObsidian?: string[];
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

export interface ConfigPushPublica {
  habilitado: boolean;
  ntfyConfigurado: boolean;
  ntfyUrlMascarada: string;
  telegramConfigurado: boolean;
  vapidPublicKey: string;
  totalInscritos: number;
}

export interface ItemFinOpsNo {
  id: string;
  nome: string;
  tipo: NoEquipe['tipo'];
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

export interface SessaoTmuxInfo {
  nome: string;
  janelas: number;
  anexada: boolean;
  criadaEm: string;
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

export interface DetalheOrdem {
  ordemId: string;
  conteudo: string;
  arquivo: string;
  evidenciasRelacionadas: EvidenciaItem[];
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
  manifesto: {
    projeto: { nome: string; slug: string; stacks: string[]; ehCore?: boolean };
    repositorios: Array<{ nome: string; caminho: string; branchBase: string }>;
    board: { adaptador: string; origem?: string };
    politica: { autonomia: string };
    fontesExternas?: FontesExternasProjeto;
  };
  registro: {
    ultimaVersaoRegras: string;
    nos: NoEquipe[];
  };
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

export interface ProjetoTorreVivo {
  slug: string;
  nome: string;
  ehCore?: boolean;
  stacks: string[];
  adaptador: string;
  autonomia: string;
  repositoriosCount: number;
  ultimaVersaoRegras: string;
  nos: NoEquipe[];
  runningCount: number;
  ordensAtivas: number;
  pendentesApr: number;
  alertas: string[];
  grafoConhecimento?: NoGrafoConhecimento[];
}

export interface SnapshotSidecar {
  versao: string;
  projetoAtivo: string | null;
  projetos: EntradaIndiceProjeto[];
  projetosVivos?: ProjetoTorreVivo[];
  estado: EstadoProjetoCompleto | null;
  swarms: SwarmEnxame[];
  swarmsTodos?: SwarmEnxame[];
  atualizadoEm: string;
}

export interface AprGlobalCoreItem {
  projetoSlug: string;
  projetoNome: string;
  ehCore: boolean;
  apr: Aprovacao;
}

export interface ResumoProjetoPainelCore {
  slug: string;
  nome: string;
  ehCore: boolean;
  runningCount: number;
  totalNos: number;
  ordensAtivas: number;
  pendentesApr: number;
  ultimaVersaoRegras: string;
  nosDesatualizados: number;
  custoEstimadoUsd: number;
  economiaCacheUsd: number;
  taxaCachePct: number;
}

export interface EntregaPropagacaoStatus {
  slug: string;
  nome: string;
  mensagemId: string;
  versaoAlvo?: string;
  versaoAtual: string;
  nosSincronizados: number;
  totalNosFixos: number;
  sincronizado: boolean;
}

export interface PropagacaoCoreRastreada {
  id: string;
  criadaEm: string;
  tipo: 'ORDEM' | 'APROVACAO' | 'REGRA' | 'COORDENACAO' | 'HANDOFF' | 'CONTEXTO';
  publicarRegra: boolean;
  assunto: string;
  totalDestinos: number;
  destinosSincronizados: number;
  entregas: EntregaPropagacaoStatus[];
}

export interface PainelCoreConsolidado {
  projetoCore: {
    slug: string;
    nome: string;
    ultimaVersaoRegras: string;
  } | null;
  geradoEm: string;
  totais: {
    totalProjetos: number;
    totalSatelites: number;
    projetosEmSync: number;
    totalRunning: number;
    totalOrdensAtivas: number;
    totalAprsPendentes: number;
    custoTotalUsd: number;
    economiaCacheTotalUsd: number;
    taxaCacheMediaPct: number;
  };
  porProjeto: ResumoProjetoPainelCore[];
  aprsPendentes: AprGlobalCoreItem[];
  propagacoes: PropagacaoCoreRastreada[];
}
