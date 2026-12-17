import type { VisaoAtiva } from './types';

export type TemaVitral =
  | 'vitral-classico'
  | 'obsidiana-linear'
  | 'esmeralda-comando'
  | 'pergaminho-claro'
  | 'alto-contraste';

export type AcentoVitral = 'tema' | 'ouro' | 'carmim' | 'ciano' | 'esmeralda' | 'violeta' | 'custom';

export type ModoSwarmTorre = 'satelites' | 'colmeia' | 'arvore' | 'cluster' | 'faixa-viva' | 'oculto';

export type EspacamentoHub = 'compacto' | 'normal' | 'amplo';

export type EstiloGrafoTorre = 'constelacao' | 'nebulosa' | 'blueprint' | 'orbital' | 'oculto';

export type OpacidadeGrafoTorre = 'sutil' | 'equilibrado' | 'destaque';

export interface ConfigCustomizacao {
  tema: TemaVitral;
  acento: AcentoVitral;
  acentoCustomHex: string;
  tipografia: 'editorial' | 'tecnica';
  densidade: 'compacta' | 'balanceada' | 'espacosa';
  superficie: 'vidro' | 'solido' | 'minimal';
  raioBorda: 'reto' | 'padrao' | 'suave';
  modoNavegacao: 'abas-topo' | 'rail-lateral';
  abasOcultas: VisaoAtiva[];
  abaInicial: VisaoAtiva;
  posicaoFavoritos: 'barra-topo' | 'hover-topo' | 'somente-cmdk';
  modoZen: boolean;
  mostrarMinimapa: boolean;
  modoSwarmTorre: ModoSwarmTorre;
  estiloConexao: 'hover' | 'solida' | 'pulso' | 'tracejada' | 'oculta';
  formaConexao: 'curva' | 'reta' | 'ortogonal';
  opacidadeConexao: 'sutil' | 'normal' | 'forte';
  layoutHub: 'hub-lateral' | 'orbital' | 'grade';
  modoCardHub: 'hover-expand' | 'detalhado' | 'compacto';
  espacamentoHub: EspacamentoHub;
  estiloGrafoTorre: EstiloGrafoTorre;
  opacidadeGrafoTorre: OpacidadeGrafoTorre;
  grafoTorreInterativo: boolean;
  dockHover: boolean;
  inspetorInicial: boolean;
  fundoEspaco: 'pontos' | 'liso' | 'grade';
  animacoes: 'suaves' | 'minimas';
  escalaFonte: 'compacto' | 'confortavel' | 'amplo';
  mostrarAtalhosAbas: boolean;
}

export const CUSTOMIZACAO_PADRAO: ConfigCustomizacao = {
  tema: 'vitral-classico',
  acento: 'tema',
  acentoCustomHex: '#e2ba5d',
  tipografia: 'editorial',
  densidade: 'balanceada',
  superficie: 'vidro',
  raioBorda: 'padrao',
  modoNavegacao: 'abas-topo',
  abasOcultas: [],
  abaInicial: 'torre',
  posicaoFavoritos: 'hover-topo',
  modoZen: false,
  mostrarMinimapa: true,
  modoSwarmTorre: 'colmeia',
  estiloConexao: 'hover',
  formaConexao: 'curva',
  opacidadeConexao: 'normal',
  layoutHub: 'hub-lateral',
  modoCardHub: 'hover-expand',
  espacamentoHub: 'normal',
  estiloGrafoTorre: 'constelacao',
  opacidadeGrafoTorre: 'equilibrado',
  grafoTorreInterativo: true,
  dockHover: true,
  inspetorInicial: false,
  fundoEspaco: 'pontos',
  animacoes: 'suaves',
  escalaFonte: 'confortavel',
  mostrarAtalhosAbas: true,
};

export interface PresetUiItem {
  id: string;
  nome: string;
  descricao: string;
  parcial: Partial<ConfigCustomizacao>;
}

export const PRESETS_UI: PresetUiItem[] = [
  {
    id: 'executivo-limpo',
    nome: 'Executivo Limpo',
    descricao: 'Vitral clássico com hover progressivo, favoritos em dropdown, conexões sob demanda e leitura limpa.',
    parcial: {
      ...CUSTOMIZACAO_PADRAO,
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
      fundoEspaco: 'pontos',
      estiloConexao: 'hover',
    },
  },
];

const CHAVE_STORAGE_V3 = 'vitral.customizacao.v3';
const CHAVE_STORAGE_V2 = 'vitral.customizacao.v2';
const CHAVE_STORAGE_V1 = 'vitral.customizacao.v1';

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

const ESTILO_GRAFO_VALIDO = new Set<EstiloGrafoTorre>([
  'constelacao',
  'nebulosa',
  'blueprint',
  'orbital',
  'oculto',
]);

const OPACIDADE_GRAFO_VALIDA = new Set<OpacidadeGrafoTorre>(['sutil', 'equilibrado', 'destaque']);

function normalizarConfig(parsed: Partial<ConfigCustomizacao> | null | undefined): ConfigCustomizacao {
  if (!parsed || typeof parsed !== 'object') {
    return { ...CUSTOMIZACAO_PADRAO };
  }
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
  const estiloGrafoTorre =
    typeof parsed.estiloGrafoTorre === 'string' && ESTILO_GRAFO_VALIDO.has(parsed.estiloGrafoTorre as EstiloGrafoTorre)
      ? (parsed.estiloGrafoTorre as EstiloGrafoTorre)
      : CUSTOMIZACAO_PADRAO.estiloGrafoTorre;
  const opacidadeGrafoTorre =
    typeof parsed.opacidadeGrafoTorre === 'string' &&
    OPACIDADE_GRAFO_VALIDA.has(parsed.opacidadeGrafoTorre as OpacidadeGrafoTorre)
      ? (parsed.opacidadeGrafoTorre as OpacidadeGrafoTorre)
      : CUSTOMIZACAO_PADRAO.opacidadeGrafoTorre;

  return {
    ...CUSTOMIZACAO_PADRAO,
    ...parsed,
    abasOcultas,
    abaInicial,
    acentoCustomHex,
    modoSwarmTorre,
    estiloGrafoTorre,
    opacidadeGrafoTorre,
  };
}

export function carregarCustomizacao(): ConfigCustomizacao {
  try {
    const brutoV3 = localStorage.getItem(CHAVE_STORAGE_V3);
    if (brutoV3) {
      return normalizarConfig(JSON.parse(brutoV3) as Partial<ConfigCustomizacao>);
    }
    const brutoV2 = localStorage.getItem(CHAVE_STORAGE_V2);
    if (brutoV2) {
      const baseV2 = normalizarConfig(JSON.parse(brutoV2) as Partial<ConfigCustomizacao>);
      const migrada: ConfigCustomizacao = {
        ...baseV2,
        posicaoFavoritos: 'hover-topo',
        modoCardHub: 'hover-expand',
      };
      salvarCustomizacao(migrada);
      return migrada;
    }
    const brutoV1 = localStorage.getItem(CHAVE_STORAGE_V1);
    if (brutoV1) {
      return normalizarConfig(JSON.parse(brutoV1) as Partial<ConfigCustomizacao>);
    }
    return { ...CUSTOMIZACAO_PADRAO };
  } catch {
    return { ...CUSTOMIZACAO_PADRAO };
  }
}

export function salvarCustomizacao(cfg: ConfigCustomizacao): void {
  try {
    localStorage.setItem(CHAVE_STORAGE_V3, JSON.stringify(cfg));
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
