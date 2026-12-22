import type { VisaoAtiva } from './types';

export type TemaVitral =
  | 'vitral-classico'
  | 'aurora-estelar'
  | 'cyber-vitral'
  | 'obsidiana-linear'
  | 'esmeralda-comando'
  | 'pergaminho-claro'
  | 'alto-contraste';

export type AcentoVitral = 'tema' | 'ouro' | 'carmim' | 'ciano' | 'esmeralda' | 'violeta' | 'custom';

export type ModoSwarmTorre = 'satelites' | 'colmeia' | 'arvore' | 'cluster' | 'faixa-viva' | 'oculto';

export type FiltroSubagentesTorre = 'ativos' | 'recentes-5m' | 'ultimas-2h';

export type EspacamentoHub = 'compacto' | 'normal' | 'amplo';

export type EstiloGrafoTorre = 'constelacao' | 'nebulosa' | 'blueprint' | 'orbital' | 'oculto';

export type OpacidadeGrafoTorre = 'sutil' | 'equilibrado' | 'destaque';

export type FormaNoTorre = 'capsula' | 'orbe' | 'holo' | 'anel' | 'cristal' | 'cartao';

export type LayoutProjetosTodos =
  | 'sistema-orbital'
  | 'galaxia-espiral'
  | 'arco-estelar'
  | 'constelacao-livre'
  | 'lado-a-lado'
  | 'empilhado';

export type GeometriaSetorTodos = 'orbital' | 'arco-organico' | 'colunas';

export type EstiloAuraProjeto =
  | 'nebulosa-suave'
  | 'aneis-orbitais'
  | 'aurora-dupla'
  | 'pulso-estelar'
  | 'nenhuma';

export type EstiloHud = 'flutuante' | 'compacta' | 'classica';

export type IntensidadeGlow = 'desligado' | 'sutil' | 'futurista' | 'intenso';

export type IntensidadeVidro = 'leve' | 'medio' | 'forte';

export type FundoEspaco = 'estelar' | 'nebulosa' | 'pontos' | 'grade' | 'liso';

export interface HudWidgetsConfig {
  mostrarRelogio: boolean;
  mostrarTelemetriaTokens: boolean;
  mostrarContadoresProjetos: boolean;
  mostrarBarraProjetos: boolean;
  mostrarBotaoTmux: boolean;
  mostrarBotaoPwa: boolean;
  mostrarBotaoCore: boolean;
  mostrarRotulosCanvas: boolean;
  semMoldurasTodos: boolean;
}

export const HUD_WIDGETS_PADRAO: HudWidgetsConfig = {
  mostrarRelogio: true,
  mostrarTelemetriaTokens: true,
  mostrarContadoresProjetos: true,
  mostrarBarraProjetos: true,
  mostrarBotaoTmux: true,
  mostrarBotaoPwa: true,
  mostrarBotaoCore: true,
  mostrarRotulosCanvas: true,
  semMoldurasTodos: true,
};

export interface ConfigCustomizacao {
  tema: TemaVitral;
  acento: AcentoVitral;
  acentoCustomHex: string;
  tipografia: 'editorial' | 'tecnica';
  densidade: 'compacta' | 'balanceada' | 'espacosa';
  superficie: 'vidro' | 'solido' | 'minimal';
  raioBorda: 'reto' | 'padrao' | 'suave' | 'futurista';
  formaNoTorre: FormaNoTorre;
  estiloHud: EstiloHud;
  intensidadeGlow: IntensidadeGlow;
  intensidadeVidro: IntensidadeVidro;
  modoNavegacao: 'abas-topo' | 'rail-lateral';
  abasOcultas: VisaoAtiva[];
  abaInicial: VisaoAtiva;
  posicaoFavoritos: 'barra-topo' | 'hover-topo' | 'somente-cmdk';
  modoZen: boolean;
  mostrarMinimapa: boolean;
  modoSwarmTorre: ModoSwarmTorre;
  filtroSubagentesTorre: FiltroSubagentesTorre;
  estiloConexao: 'hover' | 'solida' | 'pulso' | 'tracejada' | 'oculta';
  formaConexao: 'curva' | 'reta' | 'ortogonal';
  opacidadeConexao: 'sutil' | 'normal' | 'forte';
  layoutHub: 'hub-lateral' | 'arco-organico' | 'orbital' | 'grade';
  layoutProjetosTodos: LayoutProjetosTodos;
  geometriaSetorTodos: GeometriaSetorTodos;
  estiloAuraProjeto: EstiloAuraProjeto;
  modoCardHub: 'hover-expand' | 'detalhado' | 'compacto';
  espacamentoHub: EspacamentoHub;
  estiloGrafoTorre: EstiloGrafoTorre;
  opacidadeGrafoTorre: OpacidadeGrafoTorre;
  grafoTorreInterativo: boolean;
  dockHover: boolean;
  inspetorInicial: boolean;
  fundoEspaco: FundoEspaco;
  animacoes: 'suaves' | 'minimas';
  escalaFonte: 'compacto' | 'confortavel' | 'amplo';
  mostrarAtalhosAbas: boolean;
  hudWidgets: HudWidgetsConfig;
}

export const CUSTOMIZACAO_PADRAO: ConfigCustomizacao = {
  tema: 'vitral-classico',
  acento: 'tema',
  acentoCustomHex: '#e2ba5d',
  tipografia: 'editorial',
  densidade: 'balanceada',
  superficie: 'vidro',
  raioBorda: 'futurista',
  formaNoTorre: 'capsula',
  estiloHud: 'flutuante',
  intensidadeGlow: 'futurista',
  intensidadeVidro: 'forte',
  modoNavegacao: 'abas-topo',
  abasOcultas: [],
  abaInicial: 'torre',
  posicaoFavoritos: 'hover-topo',
  modoZen: false,
  mostrarMinimapa: true,
  modoSwarmTorre: 'colmeia',
  filtroSubagentesTorre: 'recentes-5m',
  estiloConexao: 'hover',
  formaConexao: 'curva',
  opacidadeConexao: 'normal',
  layoutHub: 'hub-lateral',
  layoutProjetosTodos: 'sistema-orbital',
  geometriaSetorTodos: 'orbital',
  estiloAuraProjeto: 'nebulosa-suave',
  modoCardHub: 'hover-expand',
  espacamentoHub: 'normal',
  estiloGrafoTorre: 'constelacao',
  opacidadeGrafoTorre: 'equilibrado',
  grafoTorreInterativo: true,
  dockHover: true,
  inspetorInicial: false,
  fundoEspaco: 'estelar',
  animacoes: 'suaves',
  escalaFonte: 'confortavel',
  mostrarAtalhosAbas: true,
  hudWidgets: { ...HUD_WIDGETS_PADRAO },
};

export interface PresetUiItem {
  id: string;
  nome: string;
  descricao: string;
  parcial: Partial<ConfigCustomizacao>;
}

export const PRESETS_UI: PresetUiItem[] = [
  {
    id: 'constelacao-futurista',
    nome: 'Constelação Futurista',
    descricao: 'Sistema orbital orgânico com cápsulas translúcidas, nebulosa suave e HUD em ilhas flutuantes.',
    parcial: {
      ...CUSTOMIZACAO_PADRAO,
      layoutProjetosTodos: 'sistema-orbital',
      geometriaSetorTodos: 'orbital',
      estiloAuraProjeto: 'nebulosa-suave',
      formaNoTorre: 'capsula',
      fundoEspaco: 'estelar',
      hudWidgets: { ...HUD_WIDGETS_PADRAO },
    },
  },
  {
    id: 'orbita-holografica',
    nome: 'Órbita Holográfica',
    descricao: 'Galáxia espiral em Aurora Estelar com nós em orbe, anéis orbitais luminosos e glow intenso.',
    parcial: {
      tema: 'aurora-estelar',
      acento: 'tema',
      tipografia: 'tecnica',
      superficie: 'vidro',
      raioBorda: 'futurista',
      formaNoTorre: 'orbe',
      layoutProjetosTodos: 'galaxia-espiral',
      geometriaSetorTodos: 'orbital',
      estiloAuraProjeto: 'aneis-orbitais',
      estiloHud: 'flutuante',
      intensidadeGlow: 'intenso',
      intensidadeVidro: 'forte',
      fundoEspaco: 'estelar',
      estiloGrafoTorre: 'orbital',
      estiloConexao: 'pulso',
      hudWidgets: { ...HUD_WIDGETS_PADRAO },
    },
  },
  {
    id: 'holo-aurora',
    nome: 'Holo Aurora',
    descricao: 'Cyber Vitral com nós translúcidos em holograma, aurora dupla e sistema orbital limpo.',
    parcial: {
      tema: 'cyber-vitral',
      acento: 'tema',
      tipografia: 'tecnica',
      superficie: 'vidro',
      raioBorda: 'futurista',
      formaNoTorre: 'holo',
      layoutProjetosTodos: 'sistema-orbital',
      geometriaSetorTodos: 'orbital',
      estiloAuraProjeto: 'aurora-dupla',
      estiloHud: 'flutuante',
      intensidadeGlow: 'futurista',
      intensidadeVidro: 'forte',
      fundoEspaco: 'nebulosa',
      estiloGrafoTorre: 'constelacao',
      estiloConexao: 'hover',
      hudWidgets: { ...HUD_WIDGETS_PADRAO },
    },
  },
  {
    id: 'anel-cosmico',
    nome: 'Anel Cósmico',
    descricao: 'Constelação livre com nós em anel orbital vazado, anéis concêntricos e estética Aurora Estelar.',
    parcial: {
      tema: 'aurora-estelar',
      acento: 'tema',
      tipografia: 'tecnica',
      superficie: 'vidro',
      raioBorda: 'futurista',
      formaNoTorre: 'anel',
      layoutProjetosTodos: 'constelacao-livre',
      geometriaSetorTodos: 'orbital',
      estiloAuraProjeto: 'aneis-orbitais',
      estiloHud: 'flutuante',
      intensidadeGlow: 'futurista',
      intensidadeVidro: 'forte',
      fundoEspaco: 'estelar',
      estiloGrafoTorre: 'orbital',
      estiloConexao: 'solida',
      hudWidgets: { ...HUD_WIDGETS_PADRAO },
    },
  },
  {
    id: 'cristal-tatico',
    nome: 'Cristal Tático',
    descricao: 'Obsidiana Linear em arco estelar com nós em cristal, arco orgânico e pulso estelar.',
    parcial: {
      tema: 'obsidiana-linear',
      acento: 'tema',
      tipografia: 'tecnica',
      superficie: 'vidro',
      raioBorda: 'futurista',
      formaNoTorre: 'cristal',
      layoutProjetosTodos: 'arco-estelar',
      geometriaSetorTodos: 'arco-organico',
      estiloAuraProjeto: 'pulso-estelar',
      estiloHud: 'flutuante',
      intensidadeGlow: 'futurista',
      intensidadeVidro: 'medio',
      fundoEspaco: 'estelar',
      modoNavegacao: 'rail-lateral',
      estiloGrafoTorre: 'blueprint',
      estiloConexao: 'solida',
      hudWidgets: { ...HUD_WIDGETS_PADRAO },
    },
  },
  {
    id: 'executivo-limpo',
    nome: 'Executivo Clássico',
    descricao: 'Cartões tradicionais com hover progressivo, favoritos em dropdown e leitura limpa.',
    parcial: {
      tema: 'vitral-classico',
      acento: 'tema',
      tipografia: 'editorial',
      raioBorda: 'padrao',
      formaNoTorre: 'cartao',
      estiloHud: 'classica',
      intensidadeGlow: 'sutil',
      intensidadeVidro: 'medio',
      fundoEspaco: 'pontos',
      estiloConexao: 'hover',
      hudWidgets: { ...HUD_WIDGETS_PADRAO, semMoldurasTodos: false },
    },
  },
  {
    id: 'war-room-denso',
    nome: 'War Room Denso',
    descricao: 'Alta densidade de informação: cards detalhados, linhas sólidas, inspetor e minimapa ativos.',
    parcial: {
      tema: 'vitral-classico',
      acento: 'tema',
      densidade: 'compacta',
      escalaFonte: 'compacto',
      modoCardHub: 'detalhado',
      formaNoTorre: 'capsula',
      estiloHud: 'compacta',
      estiloConexao: 'solida',
      inspetorInicial: true,
      mostrarMinimapa: true,
      fundoEspaco: 'grade',
      estiloGrafoTorre: 'orbital',
    },
  },
  {
    id: 'obsidiana-linear',
    nome: 'Obsidiana Linear',
    descricao: 'Grafite neutro, tipografia 100% técnica sans, rail lateral no hover e estética cirúrgica.',
    parcial: {
      tema: 'obsidiana-linear',
      acento: 'violeta',
      tipografia: 'tecnica',
      superficie: 'minimal',
      raioBorda: 'padrao',
      formaNoTorre: 'capsula',
      estiloHud: 'flutuante',
      intensidadeGlow: 'sutil',
      modoNavegacao: 'rail-lateral',
      posicaoFavoritos: 'hover-topo',
      fundoEspaco: 'liso',
      estiloConexao: 'hover',
      estiloGrafoTorre: 'blueprint',
    },
  },
  {
    id: 'pergaminho-claro',
    nome: 'Pergaminho Claro',
    descricao: 'Modo claro de alto conforto para salas iluminadas, mantendo contraste editorial.',
    parcial: {
      tema: 'pergaminho-claro',
      acento: 'tema',
      tipografia: 'editorial',
      superficie: 'solido',
      raioBorda: 'suave',
      formaNoTorre: 'capsula',
      estiloHud: 'flutuante',
      intensidadeGlow: 'desligado',
      fundoEspaco: 'pontos',
      estiloConexao: 'hover',
    },
  },
];

const CHAVE_STORAGE_V5 = 'vitral.customizacao.v5';
const CHAVE_STORAGE_V4 = 'vitral.customizacao.v4';
const CHAVE_STORAGE_V3 = 'vitral.customizacao.v3';
const CHAVE_STORAGE_V2 = 'vitral.customizacao.v2';
const CHAVE_STORAGE_V1 = 'vitral.customizacao.v1';

const TEMA_VALIDO = new Set<TemaVitral>([
  'vitral-classico',
  'aurora-estelar',
  'cyber-vitral',
  'obsidiana-linear',
  'esmeralda-comando',
  'pergaminho-claro',
  'alto-contraste',
]);

const VISAO_VALIDA = new Set<VisaoAtiva>([
  'torre',
  'ordens',
  'revisao',
  'aprovacoes',
  'evidencias',
  'mural',
  'swarm',
  'git',
  'biblioteca',
  'finops',
]);

const MODO_SWARM_VALIDO = new Set<ModoSwarmTorre>([
  'satelites',
  'colmeia',
  'arvore',
  'cluster',
  'faixa-viva',
  'oculto',
]);

const FILTRO_SUBAGENTES_VALIDO = new Set<FiltroSubagentesTorre>([
  'ativos',
  'recentes-5m',
  'ultimas-2h',
]);

const ESTILO_GRAFO_VALIDO = new Set<EstiloGrafoTorre>([
  'constelacao',
  'nebulosa',
  'blueprint',
  'orbital',
  'oculto',
]);

const OPACIDADE_GRAFO_VALIDA = new Set<OpacidadeGrafoTorre>(['sutil', 'equilibrado', 'destaque']);
const FORMA_NO_VALIDA = new Set<FormaNoTorre>(['capsula', 'orbe', 'holo', 'anel', 'cristal', 'cartao']);
const LAYOUT_HUB_VALIDO = new Set<ConfigCustomizacao['layoutHub']>([
  'hub-lateral',
  'arco-organico',
  'orbital',
  'grade',
]);
const LAYOUT_PROJETOS_VALIDO = new Set<LayoutProjetosTodos>([
  'sistema-orbital',
  'galaxia-espiral',
  'arco-estelar',
  'constelacao-livre',
  'lado-a-lado',
  'empilhado',
]);
const GEOMETRIA_SETOR_VALIDA = new Set<GeometriaSetorTodos>(['orbital', 'arco-organico', 'colunas']);
const ESTILO_AURA_VALIDO = new Set<EstiloAuraProjeto>([
  'nebulosa-suave',
  'aneis-orbitais',
  'aurora-dupla',
  'pulso-estelar',
  'nenhuma',
]);
const ESTILO_HUD_VALIDO = new Set<EstiloHud>(['flutuante', 'compacta', 'classica']);
const GLOW_VALIDO = new Set<IntensidadeGlow>(['desligado', 'sutil', 'futurista', 'intenso']);
const VIDRO_VALIDO = new Set<IntensidadeVidro>(['leve', 'medio', 'forte']);
const FUNDO_VALIDO = new Set<FundoEspaco>(['estelar', 'nebulosa', 'pontos', 'grade', 'liso']);
const RAIO_VALIDO = new Set<ConfigCustomizacao['raioBorda']>(['reto', 'padrao', 'suave', 'futurista']);

function normalizarHudWidgets(raw?: Partial<HudWidgetsConfig>): HudWidgetsConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...HUD_WIDGETS_PADRAO };
  }
  return {
    mostrarRelogio: typeof raw.mostrarRelogio === 'boolean' ? raw.mostrarRelogio : HUD_WIDGETS_PADRAO.mostrarRelogio,
    mostrarTelemetriaTokens:
      typeof raw.mostrarTelemetriaTokens === 'boolean'
        ? raw.mostrarTelemetriaTokens
        : HUD_WIDGETS_PADRAO.mostrarTelemetriaTokens,
    mostrarContadoresProjetos:
      typeof raw.mostrarContadoresProjetos === 'boolean'
        ? raw.mostrarContadoresProjetos
        : HUD_WIDGETS_PADRAO.mostrarContadoresProjetos,
    mostrarBarraProjetos:
      typeof raw.mostrarBarraProjetos === 'boolean'
        ? raw.mostrarBarraProjetos
        : HUD_WIDGETS_PADRAO.mostrarBarraProjetos,
    mostrarBotaoTmux:
      typeof raw.mostrarBotaoTmux === 'boolean' ? raw.mostrarBotaoTmux : HUD_WIDGETS_PADRAO.mostrarBotaoTmux,
    mostrarBotaoPwa:
      typeof raw.mostrarBotaoPwa === 'boolean' ? raw.mostrarBotaoPwa : HUD_WIDGETS_PADRAO.mostrarBotaoPwa,
    mostrarBotaoCore:
      typeof raw.mostrarBotaoCore === 'boolean' ? raw.mostrarBotaoCore : HUD_WIDGETS_PADRAO.mostrarBotaoCore,
    mostrarRotulosCanvas:
      typeof raw.mostrarRotulosCanvas === 'boolean'
        ? raw.mostrarRotulosCanvas
        : HUD_WIDGETS_PADRAO.mostrarRotulosCanvas,
    semMoldurasTodos:
      typeof raw.semMoldurasTodos === 'boolean' ? raw.semMoldurasTodos : HUD_WIDGETS_PADRAO.semMoldurasTodos,
  };
}

function normalizarConfig(parsed: Partial<ConfigCustomizacao> | null | undefined): ConfigCustomizacao {
  if (!parsed || typeof parsed !== 'object') {
    return { ...CUSTOMIZACAO_PADRAO, hudWidgets: { ...HUD_WIDGETS_PADRAO } };
  }
  const tema =
    typeof parsed.tema === 'string' && TEMA_VALIDO.has(parsed.tema as TemaVitral)
      ? (parsed.tema as TemaVitral)
      : CUSTOMIZACAO_PADRAO.tema;
  const abasOcultas = Array.isArray(parsed.abasOcultas)
    ? parsed.abasOcultas.filter((a): a is VisaoAtiva => typeof a === 'string' && VISAO_VALIDA.has(a as VisaoAtiva) && a !== 'torre')
    : CUSTOMIZACAO_PADRAO.abasOcultas;
  const abaInicial =
    typeof parsed.abaInicial === 'string' && VISAO_VALIDA.has(parsed.abaInicial as VisaoAtiva)
      ? (parsed.abaInicial as VisaoAtiva)
      : CUSTOMIZACAO_PADRAO.abaInicial;
  const acentoCustomHex =
    typeof parsed.acentoCustomHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.acentoCustomHex)
      ? parsed.acentoCustomHex
      : CUSTOMIZACAO_PADRAO.acentoCustomHex;
  const modoSwarmTorre =
    typeof parsed.modoSwarmTorre === 'string' && MODO_SWARM_VALIDO.has(parsed.modoSwarmTorre as ModoSwarmTorre)
      ? (parsed.modoSwarmTorre as ModoSwarmTorre)
      : CUSTOMIZACAO_PADRAO.modoSwarmTorre;
  const filtroSubagentesTorre =
    typeof parsed.filtroSubagentesTorre === 'string' &&
    FILTRO_SUBAGENTES_VALIDO.has(parsed.filtroSubagentesTorre as FiltroSubagentesTorre)
      ? (parsed.filtroSubagentesTorre as FiltroSubagentesTorre)
      : CUSTOMIZACAO_PADRAO.filtroSubagentesTorre;
  const estiloGrafoTorre =
    typeof parsed.estiloGrafoTorre === 'string' && ESTILO_GRAFO_VALIDO.has(parsed.estiloGrafoTorre as EstiloGrafoTorre)
      ? (parsed.estiloGrafoTorre as EstiloGrafoTorre)
      : CUSTOMIZACAO_PADRAO.estiloGrafoTorre;
  const opacidadeGrafoTorre =
    typeof parsed.opacidadeGrafoTorre === 'string' &&
    OPACIDADE_GRAFO_VALIDA.has(parsed.opacidadeGrafoTorre as OpacidadeGrafoTorre)
      ? (parsed.opacidadeGrafoTorre as OpacidadeGrafoTorre)
      : CUSTOMIZACAO_PADRAO.opacidadeGrafoTorre;
  const formaNoTorre =
    typeof parsed.formaNoTorre === 'string' && FORMA_NO_VALIDA.has(parsed.formaNoTorre as FormaNoTorre)
      ? (parsed.formaNoTorre as FormaNoTorre)
      : CUSTOMIZACAO_PADRAO.formaNoTorre;
  const estiloHud =
    typeof parsed.estiloHud === 'string' && ESTILO_HUD_VALIDO.has(parsed.estiloHud as EstiloHud)
      ? (parsed.estiloHud as EstiloHud)
      : CUSTOMIZACAO_PADRAO.estiloHud;
  const intensidadeGlow =
    typeof parsed.intensidadeGlow === 'string' && GLOW_VALIDO.has(parsed.intensidadeGlow as IntensidadeGlow)
      ? (parsed.intensidadeGlow as IntensidadeGlow)
      : CUSTOMIZACAO_PADRAO.intensidadeGlow;
  const intensidadeVidro =
    typeof parsed.intensidadeVidro === 'string' && VIDRO_VALIDO.has(parsed.intensidadeVidro as IntensidadeVidro)
      ? (parsed.intensidadeVidro as IntensidadeVidro)
      : CUSTOMIZACAO_PADRAO.intensidadeVidro;
  const fundoEspaco =
    typeof parsed.fundoEspaco === 'string' && FUNDO_VALIDO.has(parsed.fundoEspaco as FundoEspaco)
      ? (parsed.fundoEspaco as FundoEspaco)
      : CUSTOMIZACAO_PADRAO.fundoEspaco;
  const raioBorda =
    typeof parsed.raioBorda === 'string' && RAIO_VALIDO.has(parsed.raioBorda as ConfigCustomizacao['raioBorda'])
      ? (parsed.raioBorda as ConfigCustomizacao['raioBorda'])
      : CUSTOMIZACAO_PADRAO.raioBorda;
  const layoutHub =
    typeof parsed.layoutHub === 'string' && LAYOUT_HUB_VALIDO.has(parsed.layoutHub as ConfigCustomizacao['layoutHub'])
      ? (parsed.layoutHub as ConfigCustomizacao['layoutHub'])
      : CUSTOMIZACAO_PADRAO.layoutHub;
  const layoutProjetosTodos =
    typeof parsed.layoutProjetosTodos === 'string' &&
    LAYOUT_PROJETOS_VALIDO.has(parsed.layoutProjetosTodos as LayoutProjetosTodos)
      ? (parsed.layoutProjetosTodos as LayoutProjetosTodos)
      : CUSTOMIZACAO_PADRAO.layoutProjetosTodos;
  const geometriaSetorTodos =
    typeof parsed.geometriaSetorTodos === 'string' &&
    GEOMETRIA_SETOR_VALIDA.has(parsed.geometriaSetorTodos as GeometriaSetorTodos)
      ? (parsed.geometriaSetorTodos as GeometriaSetorTodos)
      : CUSTOMIZACAO_PADRAO.geometriaSetorTodos;
  const estiloAuraProjeto =
    typeof parsed.estiloAuraProjeto === 'string' &&
    ESTILO_AURA_VALIDO.has(parsed.estiloAuraProjeto as EstiloAuraProjeto)
      ? (parsed.estiloAuraProjeto as EstiloAuraProjeto)
      : CUSTOMIZACAO_PADRAO.estiloAuraProjeto;

  return {
    ...CUSTOMIZACAO_PADRAO,
    ...parsed,
    tema,
    abasOcultas,
    abaInicial,
    acentoCustomHex,
    modoSwarmTorre,
    filtroSubagentesTorre,
    estiloGrafoTorre,
    opacidadeGrafoTorre,
    formaNoTorre,
    layoutHub,
    layoutProjetosTodos,
    geometriaSetorTodos,
    estiloAuraProjeto,
    estiloHud,
    intensidadeGlow,
    intensidadeVidro,
    fundoEspaco,
    raioBorda,
    hudWidgets: normalizarHudWidgets(parsed.hudWidgets),
  };
}

export function carregarCustomizacao(): ConfigCustomizacao {
  try {
    const brutoV5 = localStorage.getItem(CHAVE_STORAGE_V5);
    if (brutoV5) {
      return normalizarConfig(JSON.parse(brutoV5) as Partial<ConfigCustomizacao>);
    }
    const brutoV4 = localStorage.getItem(CHAVE_STORAGE_V4);
    if (brutoV4) {
      const baseV4 = JSON.parse(brutoV4) as Partial<ConfigCustomizacao>;
      const migrada = normalizarConfig({
        ...baseV4,
        layoutProjetosTodos: 'sistema-orbital',
        geometriaSetorTodos: 'orbital',
        estiloAuraProjeto: 'nebulosa-suave',
      });
      salvarCustomizacao(migrada);
      return migrada;
    }
    const brutoV3 = localStorage.getItem(CHAVE_STORAGE_V3);
    if (brutoV3) {
      const baseV3 = JSON.parse(brutoV3) as Partial<ConfigCustomizacao>;
      const migrada = normalizarConfig({
        ...baseV3,
        raioBorda: 'futurista',
        formaNoTorre: 'capsula',
        layoutProjetosTodos: 'sistema-orbital',
        geometriaSetorTodos: 'orbital',
        estiloAuraProjeto: 'nebulosa-suave',
        estiloHud: 'flutuante',
        intensidadeGlow: 'futurista',
        intensidadeVidro: 'forte',
        fundoEspaco: 'estelar',
        hudWidgets: { ...HUD_WIDGETS_PADRAO },
      });
      salvarCustomizacao(migrada);
      return migrada;
    }
    const brutoV2 = localStorage.getItem(CHAVE_STORAGE_V2);
    if (brutoV2) {
      const baseV2 = normalizarConfig(JSON.parse(brutoV2) as Partial<ConfigCustomizacao>);
      const migrada: ConfigCustomizacao = {
        ...baseV2,
        posicaoFavoritos: 'hover-topo',
        modoCardHub: 'hover-expand',
        raioBorda: 'futurista',
        formaNoTorre: 'capsula',
        layoutProjetosTodos: 'sistema-orbital',
        geometriaSetorTodos: 'orbital',
        estiloAuraProjeto: 'nebulosa-suave',
        estiloHud: 'flutuante',
        intensidadeGlow: 'futurista',
        intensidadeVidro: 'forte',
        fundoEspaco: 'estelar',
        hudWidgets: { ...HUD_WIDGETS_PADRAO },
      };
      salvarCustomizacao(migrada);
      return migrada;
    }
    const brutoV1 = localStorage.getItem(CHAVE_STORAGE_V1);
    if (brutoV1) {
      return normalizarConfig(JSON.parse(brutoV1) as Partial<ConfigCustomizacao>);
    }
    return { ...CUSTOMIZACAO_PADRAO, hudWidgets: { ...HUD_WIDGETS_PADRAO } };
  } catch {
    return { ...CUSTOMIZACAO_PADRAO, hudWidgets: { ...HUD_WIDGETS_PADRAO } };
  }
}

export function salvarCustomizacao(cfg: ConfigCustomizacao): void {
  try {
    localStorage.setItem(CHAVE_STORAGE_V5, JSON.stringify(cfg));
  } catch {
  }
}

function hexParaRgb(hex: string): { r: number; g: number; b: number } | null {
  const limpo = hex.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(limpo)) return null;
  return {
    r: Number.parseInt(limpo.slice(1, 3), 16),
    g: Number.parseInt(limpo.slice(3, 5), 16),
    b: Number.parseInt(limpo.slice(5, 7), 16),
  };
}

export function aplicarCustomizacaoNoDocumento(cfg: ConfigCustomizacao): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  if (cfg.tema === 'vitral-classico') {
    root.removeAttribute('data-vitral-tema');
  } else {
    root.setAttribute('data-vitral-tema', cfg.tema);
  }

  if (cfg.acento === 'custom') {
    root.removeAttribute('data-vitral-acento');
    const rgb = hexParaRgb(cfg.acentoCustomHex);
    if (rgb) {
      root.style.setProperty('--v-gold', cfg.acentoCustomHex);
      root.style.setProperty(
        '--v-border-gold',
        `rgb(${Math.round(rgb.r * 0.65)}, ${Math.round(rgb.g * 0.65)}, ${Math.round(rgb.b * 0.65)})`,
      );
      root.style.setProperty('--v-accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
    }
  } else {
    root.style.removeProperty('--v-gold');
    root.style.removeProperty('--v-border-gold');
    root.style.removeProperty('--v-accent-rgb');
    if (cfg.acento === 'tema') {
      root.removeAttribute('data-vitral-acento');
    } else {
      root.setAttribute('data-vitral-acento', cfg.acento);
    }
  }

  root.setAttribute('data-vitral-tipografia', cfg.tipografia);
  root.setAttribute('data-vitral-densidade', cfg.densidade);
  root.setAttribute('data-vitral-superficie', cfg.superficie);
  root.setAttribute('data-vitral-raio', cfg.raioBorda);
  root.setAttribute('data-vitral-no', cfg.formaNoTorre);
  root.setAttribute('data-vitral-hud', cfg.estiloHud);
  root.setAttribute('data-vitral-glow', cfg.intensidadeGlow);
  root.setAttribute('data-vitral-vidro', cfg.intensidadeVidro);

  root.style.fontSize =
    cfg.escalaFonte === 'compacto' ? '13px' : cfg.escalaFonte === 'amplo' ? '15px' : '14px';

  if (cfg.animacoes === 'minimas') {
    root.classList.add('vitral-reduced-motion');
  } else {
    root.classList.remove('vitral-reduced-motion');
  }
}

export function exportarCustomizacaoJson(cfg: ConfigCustomizacao): string {
  return JSON.stringify(cfg, null, 2);
}

export function importarCustomizacaoJson(raw: string): ConfigCustomizacao {
  const parsed = JSON.parse(raw) as Partial<ConfigCustomizacao>;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JSON de customização inválido.');
  }
  return normalizarConfig(parsed);
}
