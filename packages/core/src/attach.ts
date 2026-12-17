import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import {
  normalizarSlug,
  obterArquivoConfigGlobal,
  obterArquivoIndiceProjetos,
  obterCaminhosProjeto,
} from './paths.js';
import { agoraIso, garantirPasta, gravarJson, gravarTexto, lerJson, lerTexto } from './store.js';
import type {
  ConfiguracaoGlobalVitral,
  EntradaIndiceProjeto,
  IndiceAprovacoes,
  IndiceOrdens,
  IndiceProjetos,
  ModoManifesto,
  NoEquipe,
  PoliticaAutonomia,
  ProjetoManifesto,
  RegistroTimes,
  RepositorioManifesto,
  TipoAdaptadorBoard,
} from './types.js';

export interface ResultadoDeteccao {
  nomeSugerido: string;
  slugSugerido: string;
  repositorios: RepositorioManifesto[];
  stacks: string[];
  adaptadorSugerido: TipoAdaptadorBoard;
}

export interface OpcoesAnexacao {
  caminhoRaiz: string;
  nome?: string;
  slug?: string;
  repositorios?: RepositorioManifesto[];
  stacks?: string[];
  modo?: ModoManifesto;
  adaptador?: TipoAdaptadorBoard;
  autonomia?: PoliticaAutonomia;
  timesPadrao?: number;
  nucleosAtivos?: string[];
  origemBoard?: string;
  integrarSwarmNativo?: boolean;
  ehCore?: boolean;
}

export const NUCLEOS_PADRAO = [
  'Guia de Arquitetura',
  'Descoberta/Board',
  'Operações/Ambiente',
  'Radar de PRs',
  'Mentor Didático',
];

function executarGit(cwd: string, args: string[]): string {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function detectarBranchBase(repoPath: string): string {
  const refHead = executarGit(repoPath, ['symbolic-ref', 'refs/remotes/origin/HEAD']);
  if (refHead) {
    const ultima = refHead.split('/').pop();
    if (ultima) return ultima;
  }
  const branches = executarGit(repoPath, ['branch', '--list', 'develop', 'main', 'master']);
  if (branches.includes('develop')) return 'develop';
  if (branches.includes('main')) return 'main';
  if (branches.includes('master')) return 'master';
  const atual = executarGit(repoPath, ['branch', '--show-current']);
  return atual || 'main';
}

function detectarStacksEmPasta(pasta: string, acumuladas: Set<string>): void {
  if (existsSync(join(pasta, 'pubspec.yaml'))) acumuladas.add('Flutter');
  if (existsSync(join(pasta, 'go.mod'))) acumuladas.add('Go');
  if (existsSync(join(pasta, 'Cargo.toml'))) acumuladas.add('Rust');
  if (existsSync(join(pasta, 'pyproject.toml')) || existsSync(join(pasta, 'requirements.txt'))) {
    acumuladas.add('Python');
  }
  const pkgPath = join(pasta, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = lerJson<{ dependencies?: Record<string, string>; devDependencies?: Record<string, string> }>(pkgPath, {});
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (deps.react) acumuladas.add('React');
    else acumuladas.add('Node/TypeScript');
  }
  try {
    const entries = readdirSync(pasta);
    if (entries.some(e => e.endsWith('.csproj') || e.endsWith('.sln'))) {
      acumuladas.add('.NET');
    }
  } catch {
  }
}

export function detectarProjeto(caminhoRaiz: string): ResultadoDeteccao {
  const raizAbs = resolve(caminhoRaiz);
  const nomePasta = basename(raizAbs) || 'projeto';
  const stacks = new Set<string>();
  const repositorios: RepositorioManifesto[] = [];

  if (existsSync(join(raizAbs, '.git'))) {
    const remoto = executarGit(raizAbs, ['remote', 'get-url', 'origin']);
    repositorios.push({
      nome: nomePasta,
      caminho: raizAbs,
      branchBase: detectarBranchBase(raizAbs),
      ...(remoto ? { remoto } : {}),
    });
    detectarStacksEmPasta(raizAbs, stacks);
  } else if (existsSync(raizAbs)) {
    for (const item of readdirSync(raizAbs)) {
      if (item.startsWith('.')) continue;
      const sub = join(raizAbs, item);
      try {
        if (!statSync(sub).isDirectory()) continue;
      } catch {
        continue;
      }
      if (existsSync(join(sub, '.git'))) {
        const remoto = executarGit(sub, ['remote', 'get-url', 'origin']);
        repositorios.push({
          nome: item,
          caminho: sub,
          branchBase: detectarBranchBase(sub),
          ...(remoto ? { remoto } : {}),
        });
        detectarStacksEmPasta(sub, stacks);
      }
    }
  }

  if (repositorios.length === 0) {
    detectarStacksEmPasta(raizAbs, stacks);
    repositorios.push({
      nome: nomePasta,
      caminho: raizAbs,
      branchBase: 'main',
    });
  }

  const temGithub = repositorios.some(r => (r.remoto ?? '').toLowerCase().includes('github.com'));
  return {
    nomeSugerido: nomePasta,
    slugSugerido: normalizarSlug(nomePasta),
    repositorios,
    stacks: stacks.size > 0 ? Array.from(stacks) : ['Genérico'],
    adaptadorSugerido: temGithub ? 'github' : 'local-markdown',
  };
}

export function lerConfiguracaoGlobal(): ConfiguracaoGlobalVitral {
  const cfg = lerJson<Partial<ConfiguracaoGlobalVitral>>(obterArquivoConfigGlobal(), {});
  return {
    portaSidecar: typeof cfg.portaSidecar === 'number' && cfg.portaSidecar > 0 ? cfg.portaSidecar : 5200,
    alertaSemAtualizacaoMinutos:
      typeof cfg.alertaSemAtualizacaoMinutos === 'number' && cfg.alertaSemAtualizacaoMinutos > 0
        ? cfg.alertaSemAtualizacaoMinutos
        : 45,
  };
}

export function lerIndiceProjetos(): IndiceProjetos {
  return lerJson<IndiceProjetos>(obterArquivoIndiceProjetos(), {
    versao: '1.0',
    projetoAtivo: null,
    projetos: [],
  });
}

function criarNosIniciais(manifesto: ProjetoManifesto, agora: string): NoEquipe[] {
  const nos: NoEquipe[] = [];
  if (manifesto.equipe.orquestrador) {
    nos.push({
      id: 'orquestrador',
      tipo: 'orquestrador',
      nome: 'Orquestrador',
      papel: 'Orquestração central e decisões',
      prefixoWorktree: '-',
      estado: 'IDLE',
      modelo: 'Neon High',
      complexidade: 'alta',
      ordemAtual: null,
      faseAtual: 'pronto',
      worktree: '-',
      syncRegras: 'v1',
      conversationId: '',
      swarmId: null,
      resumo: 'Pronto para receber demandas e despachar ordens ORD.',
      ultimaAtividade: agora,
    });
  }

  const totalTimes = Math.max(1, manifesto.equipe.timesPadrao);
  for (let i = 0; i < totalTimes; i += 1) {
    const letra = String.fromCharCode(65 + i);
    const id = `time-${letra.toLowerCase()}`;
    nos.push({
      id,
      tipo: 'time',
      nome: `Time ${letra}`,
      papel: 'Entrega paralela em worktree',
      prefixoWorktree: `t${letra.toLowerCase()}-`,
      estado: 'IDLE',
      modelo: 'Neon Medium',
      complexidade: 'media',
      ordemAtual: null,
      faseAtual: 'ocioso',
      worktree: '-',
      syncRegras: 'v1',
      conversationId: '',
      swarmId: null,
      resumo: 'Aguardando despacho de ordem.',
      ultimaAtividade: agora,
    });
  }

  for (const nucleo of manifesto.equipe.nucleosAtivos) {
    const slugNuc = normalizarSlug(nucleo);
    nos.push({
      id: `nuc-${slugNuc}`,
      tipo: 'nucleo',
      nome: nucleo,
      papel: 'Núcleo especializado somente leitura',
      prefixoWorktree: 'sem-worktree',
      estado: 'IDLE',
      modelo: 'Hydrogen',
      complexidade: 'baixa',
      ordemAtual: null,
      faseAtual: 'disponivel',
      worktree: 'sem-worktree',
      syncRegras: 'v1',
      conversationId: '',
      swarmId: null,
      resumo: `Núcleo ${nucleo} disponível sob demanda.`,
      ultimaAtividade: agora,
    });
  }

  return nos;
}

export function anexarProjeto(opcoes: OpcoesAnexacao): { entrada: EntradaIndiceProjeto; manifesto: ProjetoManifesto } {
  const raizAbs = resolve(opcoes.caminhoRaiz);
  const detectado = detectarProjeto(raizAbs);
  const nome = opcoes.nome?.trim() || detectado.nomeSugerido;
  const slug = normalizarSlug(opcoes.slug?.trim() || nome);
  const modo: ModoManifesto = opcoes.modo ?? 'hibrido';
  const repositorios = opcoes.repositorios && opcoes.repositorios.length > 0 ? opcoes.repositorios : detectado.repositorios;
  const stacks = opcoes.stacks && opcoes.stacks.length > 0 ? opcoes.stacks : detectado.stacks;
  const adaptador: TipoAdaptadorBoard = opcoes.adaptador ?? detectado.adaptadorSugerido;
  const autonomia: PoliticaAutonomia = opcoes.autonomia ?? 'local-apenas';
  const timesPadrao = opcoes.timesPadrao ?? (repositorios.length > 1 ? 2 : 1);
  const nucleosAtivos = opcoes.nucleosAtivos ?? NUCLEOS_PADRAO;

  const manifesto: ProjetoManifesto = {
    schema: 'vitral.projeto/v1',
    projeto: {
      nome,
      slug,
      stacks,
      ...(opcoes.ehCore ? { ehCore: true } : {}),
    },
    repositorios,
    equipe: {
      orquestrador: true,
      timesPadrao,
      nucleosAtivos,
      integrarSwarmNativo: opcoes.integrarSwarmNativo ?? true,
    },
    board: {
      adaptador,
      ...(opcoes.origemBoard ? { origem: opcoes.origemBoard } : {}),
    },
    politica: {
      autonomia,
      exigirAprParaMerge: true,
      exigirEvidenciaVisual: true,
      regrasExtras: [],
    },
  };

  const caminhos = obterCaminhosProjeto(slug);
  garantirPasta(caminhos.raizEstado);
  garantirPasta(caminhos.ordensDir);
  garantirPasta(caminhos.mensagensDir);
  garantirPasta(caminhos.evidenciasDir);

  const caminhoManifesto =
    modo === 'hibrido' ? join(raizAbs, '.vitral', 'projeto.json') : caminhos.manifestoInterno;

  gravarJson(caminhoManifesto, manifesto);
  gravarJson(caminhos.manifestoInterno, manifesto);

  const agora = agoraIso();
  if (!existsSync(caminhos.registroTimes)) {
    const reg: RegistroTimes = {
      versaoProtocolo: '2.0',
      ultimaVersaoRegras: 'v1',
      nos: criarNosIniciais(manifesto, agora),
    };
    gravarJson(caminhos.registroTimes, reg);
  }
  if (!existsSync(caminhos.ordensIndice)) {
    const ordIdx: IndiceOrdens = { ordens: [] };
    gravarJson(caminhos.ordensIndice, ordIdx);
  }
  if (!existsSync(caminhos.aprovacoes)) {
    const aprIdx: IndiceAprovacoes = { aprovacoes: [] };
    gravarJson(caminhos.aprovacoes, aprIdx);
  }
  if (!existsSync(caminhos.regrasChangelog)) {
    gravarTexto(
      caminhos.regrasChangelog,
      `# Changelog de Regras — ${nome}\n\n## v1 — ${agora.slice(0, 10)} (Autor: orquestrador)\n- **Resumo:** Política inicial: ${autonomia} · adaptador ${adaptador}.\n`,
    );
  }
  if (!existsSync(caminhos.muralIndice)) {
    gravarTexto(
      caminhos.muralIndice,
      `# Mural Inter-Times — ${nome}\n\n| ID | Data | De | Para | Tipo | Assunto | Arquivo |\n|---|---|---|---|---|---|---|\n`,
    );
  }
  if (!existsSync(caminhos.boardMarkdown)) {
    gravarTexto(
      caminhos.boardMarkdown,
      `# Board Local — ${nome}\n\n- [ ] Configurar primeira ordem de entrega\n`,
    );
  }

  const indice = lerIndiceProjetos();
  const entrada: EntradaIndiceProjeto = {
    slug,
    nome,
    caminhoRaiz: raizAbs,
    modoManifesto: modo,
    caminhoManifesto,
    adaptador,
    autonomia,
    repositorios: repositorios.map(r => r.nome),
    ...(opcoes.ehCore ? { ehCore: true } : {}),
    anexadoEm: agora,
    atualizadoEm: agora,
  };

  const existenteIdx = indice.projetos.findIndex(p => p.slug === slug);
  if (existenteIdx >= 0) {
    entrada.anexadoEm = indice.projetos[existenteIdx].anexadoEm;
    indice.projetos[existenteIdx] = entrada;
  } else {
    indice.projetos.push(entrada);
  }
  indice.projetos.sort((a, b) => Number(Boolean(b.ehCore)) - Number(Boolean(a.ehCore)));
  indice.projetoAtivo = slug;
  gravarJson(obterArquivoIndiceProjetos(), indice);

  return { entrada, manifesto };
}

export function definirProjetoAtivo(slug: string): EntradaIndiceProjeto {
  const indice = lerIndiceProjetos();
  const alvo = indice.projetos.find(p => p.slug === normalizarSlug(slug));
  if (!alvo) {
    throw new Error(`Projeto não encontrado no índice: ${slug}`);
  }
  indice.projetoAtivo = alvo.slug;
  gravarJson(obterArquivoIndiceProjetos(), indice);
  return alvo;
}

export function desanexarProjeto(slug: string, removerEstado = false): boolean {
  const norm = normalizarSlug(slug);
  const indice = lerIndiceProjetos();
  const antes = indice.projetos.length;
  indice.projetos = indice.projetos.filter(p => p.slug !== norm);
  if (indice.projetos.length === antes) return false;
  if (indice.projetoAtivo === norm) {
    indice.projetoAtivo = indice.projetos[0]?.slug ?? null;
  }
  gravarJson(obterArquivoIndiceProjetos(), indice);
  if (removerEstado) {
    const caminhos = obterCaminhosProjeto(norm);
    if (existsSync(caminhos.raizEstado)) {
      rmSync(caminhos.raizEstado, { recursive: true, force: true });
    }
  }
  return true;
}

export function localizarProjetoPorCaminho(caminhoWorkspace: string): EntradaIndiceProjeto | null {
  const alvo = resolve(caminhoWorkspace).toLowerCase();
  const indice = lerIndiceProjetos();
  for (const proj of indice.projetos) {
    const raiz = resolve(proj.caminhoRaiz).toLowerCase();
    if (alvo === raiz || alvo.startsWith(`${raiz}\\`) || alvo.startsWith(`${raiz}/`)) {
      return proj;
    }
  }
  return null;
}

export function vincularFontesExternas(
  slug: string,
  fontes: {
    pastaFederacao?: string;
    pastaEvidencias?: string;
    pastasDocumentos?: string[];
    pastaObsidian?: string;
    arquivoEstadoObsidian?: string;
    linksObsidian?: string[];
  },
): ProjetoManifesto {
  const norm = normalizarSlug(slug);
  const indice = lerIndiceProjetos();
  const entrada = indice.projetos.find(p => p.slug === norm);
  if (!entrada) {
    throw new Error(`Projeto não encontrado no índice: ${slug}`);
  }
  const caminhos = obterCaminhosProjeto(norm);
  const manifesto =
    (existsSync(entrada.caminhoManifesto) ? lerJson<ProjetoManifesto | null>(entrada.caminhoManifesto, null) : null) ??
    lerJson<ProjetoManifesto | null>(caminhos.manifestoInterno, null);
  if (!manifesto) {
    throw new Error(`Manifesto ausente para o projeto: ${norm}`);
  }

  const novasFontes: NonNullable<ProjetoManifesto['fontesExternas']> = {
    ...(manifesto.fontesExternas ?? {}),
  };

  if (fontes.pastaFederacao !== undefined) {
    const pasta = fontes.pastaFederacao.trim();
    if (!pasta) {
      delete novasFontes.pastaFederacao;
    } else {
      const abs = resolve(pasta);
      if (!existsSync(abs) || !statSync(abs).isDirectory()) {
        throw new Error(`Pasta de federação não encontrada: ${abs}`);
      }
      novasFontes.pastaFederacao = abs;
    }
  }

  if (fontes.pastaEvidencias !== undefined) {
    const pasta = fontes.pastaEvidencias.trim();
    if (!pasta) {
      delete novasFontes.pastaEvidencias;
    } else {
      const abs = resolve(pasta);
      if (!existsSync(abs) || !statSync(abs).isDirectory()) {
        throw new Error(`Pasta de evidências não encontrada: ${abs}`);
      }
      novasFontes.pastaEvidencias = abs;
    }
  }

  if (fontes.pastasDocumentos !== undefined) {
    const vistas = new Set<string>();
    const normalizadas: string[] = [];
    for (const item of fontes.pastasDocumentos) {
      const limpa = item.trim();
      if (!limpa) continue;
      const abs = resolve(limpa);
      if (!existsSync(abs) || !statSync(abs).isDirectory()) {
        throw new Error(`Pasta de documentos não encontrada: ${abs}`);
      }
      const chave = abs.toLowerCase();
      if (!vistas.has(chave)) {
        vistas.add(chave);
        normalizadas.push(abs);
      }
    }
    if (normalizadas.length > 0) {
      novasFontes.pastasDocumentos = normalizadas;
    } else {
      delete novasFontes.pastasDocumentos;
    }
  }

  if (fontes.pastaObsidian !== undefined) {
    const pasta = fontes.pastaObsidian.trim();
    if (!pasta) {
      delete novasFontes.pastaObsidian;
    } else {
      const abs = resolve(pasta);
      if (!existsSync(abs) || !statSync(abs).isDirectory()) {
        throw new Error(`Pasta Obsidian não encontrada: ${abs}`);
      }
      novasFontes.pastaObsidian = abs;
    }
  }

  if (fontes.arquivoEstadoObsidian !== undefined) {
    const arq = fontes.arquivoEstadoObsidian.trim();
    if (!arq) delete novasFontes.arquivoEstadoObsidian;
    else novasFontes.arquivoEstadoObsidian = arq;
  }

  if (fontes.linksObsidian !== undefined) {
    const limpos = fontes.linksObsidian.map(x => x.trim()).filter(Boolean);
    if (limpos.length > 0) novasFontes.linksObsidian = limpos;
    else delete novasFontes.linksObsidian;
  }

  if (Object.keys(novasFontes).length > 0) {
    manifesto.fontesExternas = novasFontes;
  } else {
    delete manifesto.fontesExternas;
  }

  gravarJson(caminhos.manifestoInterno, manifesto);
  if (entrada.caminhoManifesto !== caminhos.manifestoInterno && existsSync(entrada.caminhoManifesto)) {
    gravarJson(entrada.caminhoManifesto, manifesto);
  }

  entrada.atualizadoEm = agoraIso();
  gravarJson(obterArquivoIndiceProjetos(), indice);
  return manifesto;
}
