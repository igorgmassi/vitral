export interface ConfigCustomizacao {
  estiloConexao: 'hover' | 'solida' | 'pulso' | 'tracejada' | 'oculta';
  formaConexao: 'curva' | 'reta' | 'ortogonal';
  opacidadeConexao: 'sutil' | 'normal' | 'forte';
  layoutHub: 'hub-lateral' | 'orbital' | 'grade';
  modoCardHub: 'hover-expand' | 'detalhado' | 'compacto';
  dockHover: boolean;
  inspetorInicial: boolean;
  fundoEspaco: 'pontos' | 'liso' | 'grade';
  animacoes: 'suaves' | 'minimas';
  escalaFonte: 'compacto' | 'confortavel' | 'amplo';
  mostrarAtalhosAbas: boolean;
}

export const CUSTOMIZACAO_PADRAO: ConfigCustomizacao = {
  estiloConexao: 'hover',
  formaConexao: 'curva',
  opacidadeConexao: 'normal',
  layoutHub: 'hub-lateral',
  modoCardHub: 'hover-expand',
  dockHover: true,
  inspetorInicial: false,
  fundoEspaco: 'pontos',
  animacoes: 'suaves',
  escalaFonte: 'confortavel',
  mostrarAtalhosAbas: true,
};

const CHAVE_STORAGE = 'vitral.customizacao.v1';

export function carregarCustomizacao(): ConfigCustomizacao {
  try {
    const bruto = localStorage.getItem(CHAVE_STORAGE);
    if (!bruto) return { ...CUSTOMIZACAO_PADRAO };
    const parsed = JSON.parse(bruto) as Partial<ConfigCustomizacao>;
    return {
      ...CUSTOMIZACAO_PADRAO,
      ...parsed,
    };
  } catch {
    return { ...CUSTOMIZACAO_PADRAO };
  }
}

export function salvarCustomizacao(cfg: ConfigCustomizacao): void {
  try {
    localStorage.setItem(CHAVE_STORAGE, JSON.stringify(cfg));
  } catch {
  }
}
