import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  despacharOrdem,
  enviarMensagemMural,
  listarProjetosAnexados,
  montarContextPack,
  propagarDoCoreParaProjetos,
  sanitizarTexto,
  sincronizarNotaVivaObsidian,
  type Complexidade,
  type EntradaIndiceProjeto,
  type Ordem,
} from '@vitral/core';
import {
  criarSessaoTmux,
  enviarParaTmux,
  listarSessoesTmux,
  validarNomeSessaoTmux,
  verificarTmuxDisponivel,
  type SessaoTmuxInfo,
} from './terminal-tmux.js';

export type ModoComandoMobile = 'mural' | 'ordem' | 'tmux' | 'conversa';

export interface ProjetoComandoMobileResumo {
  slug: string;
  nome: string;
  ehCore: boolean;
  repositorios: string[];
}

export interface StatusComandoMobile {
  tmuxDisponivel: boolean;
  sessoesTmux: SessaoTmuxInfo[];
  antigravityCreateDisponivel: boolean;
  claudeCliDisponivel: boolean;
  projetosDisponiveis: ProjetoComandoMobileResumo[];
}

export interface PayloadDespachoOrdemMobile {
  projetoSlug?: string;
  titulo?: string;
  para?: string;
  repositorios?: string[];
  complexidade?: string;
  prioridade?: string;
  descricao?: string;
  forcar?: boolean;
}

export interface PayloadComandoMobile {
  modo?: string;
  projetoSlug?: string;
  titulo?: string;
  comando?: string;
  para?: string;
  complexidade?: string;
  incluirContextPack?: boolean;
  sessaoTmux?: string;
  enviarEnter?: boolean;
}

export interface ResultadoDespachoOrdemMobile {
  ok: true;
  projetoSlug: string;
  ordem: Ordem;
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
  ordem?: Ordem;
  sessao?: string;
  sessaoCriada?: boolean;
  conversaCriada?: boolean;
  conversationId?: string;
  contextPackIncluido?: boolean;
  aviso?: string;
}

export class ErroComandoMobile extends Error {
  readonly status: number;
  readonly codigo?: string;

  constructor(status: number, mensagem: string, codigo?: string) {
    super(mensagem);
    this.name = 'ErroComandoMobile';
    this.status = status;
    this.codigo = codigo;
  }
}

const MODOS_VALIDOS = new Set<ModoComandoMobile>(['mural', 'ordem', 'tmux', 'conversa']);
const COMPLEXIDADES_VALIDAS = new Set<Complexidade>(['baixa', 'media', 'alta']);
const LIMITE_COMANDO_BRUTO = 8000;
const LIMITE_COMANDO_SANITIZADO = 4000;
const LIMITE_TITULO_BRUTO = 300;
const LIMITE_TITULO_SANITIZADO = 180;
const LIMITE_DESCRICAO_BRUTA = 6000;
const LIMITE_PROMPT_TOTAL = 7500;
const TIMEOUT_CREATE_CONVERSATION_MS = 8000;

function arquivoEhExecutavel(caminho: string): boolean {
  if (!caminho || !existsSync(caminho)) return false;
  try {
    if (!statSync(caminho).isFile()) return false;
    accessSync(caminho, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function detectarClaudeCliDisponivel(): boolean {
  const nomeBin = process.platform === 'win32' ? 'claude.exe' : 'claude';
  const casa = homedir();
  const candidatosFixos = [
    join(casa, '.local', 'bin', nomeBin),
    join(casa, '.claude', 'local', nomeBin),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
    '/usr/bin/claude',
  ];
  for (const c of candidatosFixos) {
    if (arquivoEhExecutavel(c)) return true;
  }
  const separador = process.platform === 'win32' ? ';' : ':';
  const dirsPath = (process.env.PATH ?? '').split(separador);
  for (const dir of dirsPath) {
    const limpo = dir.trim();
    if (!limpo) continue;
    if (arquivoEhExecutavel(join(limpo, nomeBin))) return true;
  }
  return false;
}

export function antigravityCreateDisponivelNoProcesso(): boolean {
  return Boolean(
    process.env.ANTIGRAVITY_LS_ADDRESS?.trim() &&
      process.env.ANTIGRAVITY_CSRF_TOKEN?.trim(),
  );
}

export function obterStatusComandoMobile(): StatusComandoMobile {
  const tmux = verificarTmuxDisponivel();
  const sessoesTmux = tmux.disponivel ? listarSessoesTmux() : [];
  const indice = listarProjetosAnexados();
  return {
    tmuxDisponivel: tmux.disponivel,
    sessoesTmux,
    antigravityCreateDisponivel: antigravityCreateDisponivelNoProcesso(),
    claudeCliDisponivel: detectarClaudeCliDisponivel(),
    projetosDisponiveis: indice.projetos.map(p => ({
      slug: p.slug,
      nome: p.nome,
      ehCore: Boolean(p.ehCore),
      repositorios: p.repositorios,
    })),
  };
}

function normalizarComplexidade(valor?: string): Complexidade {
  const limpo = String(valor ?? '').trim().toLowerCase() as Complexidade;
  if (COMPLEXIDADES_VALIDAS.has(limpo)) return limpo;
  return 'media';
}

function sanitizarSlugSessao(slug: string): string {
  const base = slug
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return base || 'geral';
}

function resolverProjetoAlvo(
  projetoSlug?: string,
  projetoAtivoPadrao?: string | null,
): EntradaIndiceProjeto {
  const indice = listarProjetosAnexados();
  const solicitado = String(projetoSlug ?? '').trim();
  if (solicitado) {
    const achado = indice.projetos.find(p => p.slug === solicitado);
    if (!achado) {
      throw new ErroComandoMobile(404, `Projeto não encontrado: ${sanitizarTexto(solicitado, 64)}`);
    }
    return achado;
  }
  const candidatos = [
    projetoAtivoPadrao?.trim(),
    indice.projetoAtivo?.trim(),
    indice.projetos.find(p => p.ehCore)?.slug,
    indice.projetos[0]?.slug,
  ].filter((x): x is string => Boolean(x));
  for (const slug of candidatos) {
    const achado = indice.projetos.find(p => p.slug === slug);
    if (achado) return achado;
  }
  throw new ErroComandoMobile(400, 'Nenhum projeto anexado disponível para receber o comando.');
}

function sanitizarTituloOpcional(valor?: string): string {
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') {
    throw new ErroComandoMobile(400, 'Campo titulo inválido.');
  }
  if (valor.length > LIMITE_TITULO_BRUTO) {
    throw new ErroComandoMobile(400, `Título excedeu o limite de ${LIMITE_TITULO_BRUTO} caracteres.`);
  }
  return sanitizarTexto(valor, LIMITE_TITULO_SANITIZADO);
}

function garantirSessaoTmuxParaProjeto(
  sessao: string,
  cwd?: string,
): { sessao: string; criada: boolean } {
  const tmux = verificarTmuxDisponivel();
  if (!tmux.disponivel) {
    throw new ErroComandoMobile(503, 'tmux não está disponível neste host.');
  }
  let nomeValido: string;
  try {
    nomeValido = validarNomeSessaoTmux(sessao);
  } catch (err) {
    throw new ErroComandoMobile(400, err instanceof Error ? err.message : 'Nome de sessão tmux inválido.');
  }
  const existentes = listarSessoesTmux();
  if (existentes.some(s => s.nome === nomeValido)) {
    return { sessao: nomeValido, criada: false };
  }
  try {
    criarSessaoTmux(nomeValido, cwd);
    return { sessao: nomeValido, criada: true };
  } catch (err) {
    const msg = sanitizarTexto(err instanceof Error ? err.message : 'Falha ao criar sessão tmux.', 240);
    throw new ErroComandoMobile(400, msg);
  }
}

export function despacharOrdemComandoMobile(
  payload: PayloadDespachoOrdemMobile,
  projetoAtivoPadrao?: string | null,
): ResultadoDespachoOrdemMobile {
  const titulo = sanitizarTituloOpcional(payload.titulo);
  if (!titulo) {
    throw new ErroComandoMobile(400, 'Informe o título da ordem.');
  }
  if (payload.descricao !== undefined && typeof payload.descricao !== 'string') {
    throw new ErroComandoMobile(400, 'Campo descricao inválido.');
  }
  if (typeof payload.descricao === 'string' && payload.descricao.length > LIMITE_DESCRICAO_BRUTA) {
    throw new ErroComandoMobile(400, `Descrição excedeu o limite de ${LIMITE_DESCRICAO_BRUTA} caracteres.`);
  }
  const projeto = resolverProjetoAlvo(payload.projetoSlug, projetoAtivoPadrao);
  const complexidade = normalizarComplexidade(payload.complexidade);
  const prioridade = payload.prioridade ? sanitizarTexto(String(payload.prioridade), 40) : '';
  const descricao = payload.descricao ? sanitizarTexto(payload.descricao, LIMITE_COMANDO_SANITIZADO) : '';
  const escopo = [prioridade ? `[Prioridade: ${prioridade}]` : '', descricao].filter(Boolean).join(' ');
  const repositorios = Array.isArray(payload.repositorios)
    ? payload.repositorios.map(r => sanitizarTexto(String(r), 120)).filter(Boolean)
    : undefined;
  const para = payload.para ? sanitizarTexto(String(payload.para), 80) : undefined;

  let ordem: Ordem;
  try {
    ordem = despacharOrdem(projeto.slug, {
      titulo,
      timeId: para || 'time-a',
      complexidade,
      repositorios,
      escopo,
      forcar: Boolean(payload.forcar),
    });
  } catch (err) {
    const msg = sanitizarTexto(err instanceof Error ? err.message : 'Falha ao despachar ordem.', 300);
    const status = msg.includes('COLISAO_REPO') ? 409 : 400;
    throw new ErroComandoMobile(status, msg, status === 409 ? 'COLISAO_REPO' : undefined);
  }
  sincronizarNotaVivaObsidian(projeto.slug, `despachar-ordem-api:${ordem.id}`);
  return {
    ok: true,
    projetoSlug: projeto.slug,
    ordem,
  };
}

function montarUrlCreateConversation(endereco: string): string {
  const limpo = endereco.trim().replace(/\/+$/, '');
  const base = /^https?:\/\//i.test(limpo) ? limpo : `http://${limpo}`;
  return `${base}/product.v1.ConversationService/CreateConversation`;
}

async function criarConversaAntigravity(
  prompt: string,
  titulo?: string,
): Promise<{ criada: boolean; conversationId?: string; aviso?: string }> {
  const endereco = process.env.ANTIGRAVITY_LS_ADDRESS?.trim() ?? '';
  const csrfToken = process.env.ANTIGRAVITY_CSRF_TOKEN?.trim() ?? '';
  if (!endereco || !csrfToken) {
    return {
      criada: false,
      aviso: 'Sessão de conversa do Antigravity indisponível neste processo; diretriz salva no mural e na nota viva.',
    };
  }
  const url = montarUrlCreateConversation(endereco);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_CREATE_CONVERSATION_MS);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': csrfToken,
      },
      body: JSON.stringify({
        prompt: prompt.slice(0, LIMITE_PROMPT_TOTAL),
        ...(titulo ? { title: titulo } : {}),
      }),
      signal: ctrl.signal,
    });
    if (!resp.ok) {
      return {
        criada: false,
        aviso: `CreateConversation respondeu HTTP ${resp.status}; diretriz preservada no mural e na nota viva.`,
      };
    }
    const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    const convObj =
      json.conversation && typeof json.conversation === 'object'
        ? (json.conversation as Record<string, unknown>)
        : null;
    const conversationId = String(
      json.conversationId ?? json.conversation_id ?? json.id ?? convObj?.id ?? '',
    ).trim();
    return {
      criada: true,
      ...(conversationId ? { conversationId } : {}),
    };
  } catch {
    return {
      criada: false,
      aviso: 'Falha ao contatar serviço de conversas local; diretriz preservada no mural e na nota viva.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function executarComandoMobile(
  payload: PayloadComandoMobile,
  projetoAtivoPadrao?: string | null,
): Promise<ResultadoComandoMobile> {
  const modoRaw = String(payload.modo ?? '').trim().toLowerCase() as ModoComandoMobile;
  if (!MODOS_VALIDOS.has(modoRaw)) {
    throw new ErroComandoMobile(400, 'Modo inválido. Use mural, ordem, tmux ou conversa.');
  }
  if (typeof payload.comando !== 'string') {
    throw new ErroComandoMobile(400, 'Informe o comando a enviar.');
  }
  if (payload.comando.length > LIMITE_COMANDO_BRUTO) {
    throw new ErroComandoMobile(400, `Comando excedeu o limite de ${LIMITE_COMANDO_BRUTO} caracteres.`);
  }
  const comando = sanitizarTexto(payload.comando, LIMITE_COMANDO_SANITIZADO);
  if (!comando) {
    throw new ErroComandoMobile(400, 'O comando não pode estar vazio.');
  }
  const titulo = sanitizarTituloOpcional(payload.titulo);
  const para = payload.para ? sanitizarTexto(String(payload.para), 80) : '';
  const slugSolicitado = String(payload.projetoSlug ?? '').trim();

  if (modoRaw === 'mural') {
    if (slugSolicitado === 'todos' || para === 'satelites') {
      const indice = listarProjetosAnexados();
      const core = indice.projetos.find(p => p.ehCore);
      if (!core) {
        throw new ErroComandoMobile(400, 'Nenhum projeto Core configurado para propagar aos satélites.');
      }
      const assunto = titulo || sanitizarTexto(comando, 120);
      const propagacao = propagarDoCoreParaProjetos(core.slug, {
        assunto,
        corpo: comando,
        tipo: 'COORDENACAO',
      });
      sincronizarNotaVivaObsidian(core.slug, 'comando-mobile-mural-todos');
      return {
        ok: true,
        modo: 'mural',
        projetoSlug: core.slug,
        propagado: true,
        propagacaoId: propagacao.propagacaoId,
        totalDestinos: propagacao.totalDestinos,
        resumo: `Propagado do Core para ${propagacao.totalDestinos} projeto(s) satélite(s).`,
      };
    }

    const projeto = resolverProjetoAlvo(slugSolicitado, projetoAtivoPadrao);
    const assunto = titulo || sanitizarTexto(comando, 120);
    const msg = enviarMensagemMural(projeto.slug, {
      de: 'operador-mobile',
      para: para || 'todos',
      tipo: 'COORDENACAO',
      assunto,
      corpo: comando,
    });
    sincronizarNotaVivaObsidian(projeto.slug, 'comando-mobile-mural');
    return {
      ok: true,
      modo: 'mural',
      projetoSlug: projeto.slug,
      propagado: false,
      mensagemId: msg.id,
      resumo: `Mensagem ${msg.id} registrada no mural de ${projeto.nome}.`,
    };
  }

  if (modoRaw === 'ordem') {
    if (slugSolicitado === 'todos') {
      throw new ErroComandoMobile(400, 'Selecione um projeto específico para despachar uma ordem.');
    }
    const projeto = resolverProjetoAlvo(slugSolicitado, projetoAtivoPadrao);
    const timeDestino = para || 'time-a';
    const complexidade = normalizarComplexidade(payload.complexidade);
    const tituloOrdem = titulo || sanitizarTexto(comando, 120);
    let ordem: Ordem;
    try {
      ordem = despacharOrdem(projeto.slug, {
        titulo: tituloOrdem,
        timeId: timeDestino,
        complexidade,
        escopo: comando,
      });
    } catch (err) {
      const msg = sanitizarTexto(err instanceof Error ? err.message : 'Falha ao despachar ordem.', 300);
      const status = msg.includes('COLISAO_REPO') ? 409 : 400;
      throw new ErroComandoMobile(status, msg, status === 409 ? 'COLISAO_REPO' : undefined);
    }
    const msg = enviarMensagemMural(projeto.slug, {
      de: 'operador-mobile',
      para: timeDestino,
      tipo: 'ORDEM',
      assunto: `${ordem.id} — ${ordem.titulo}`,
      corpo: comando,
    });
    sincronizarNotaVivaObsidian(projeto.slug, `comando-mobile-ordem:${ordem.id}`);
    return {
      ok: true,
      modo: 'ordem',
      projetoSlug: projeto.slug,
      ordemId: ordem.id,
      ordem,
      mensagemId: msg.id,
      resumo: `Ordem ${ordem.id} despachada para ${timeDestino}.`,
    };
  }

  if (modoRaw === 'tmux') {
    if (slugSolicitado === 'todos') {
      throw new ErroComandoMobile(400, 'Selecione um projeto específico para enviar ao tmux.');
    }
    const projeto = resolverProjetoAlvo(slugSolicitado, projetoAtivoPadrao);
    const sessaoSolicitada = payload.sessaoTmux?.trim() || `orch-${sanitizarSlugSessao(projeto.slug)}`;
    const infoSessao = garantirSessaoTmuxParaProjeto(sessaoSolicitada, projeto.caminhoRaiz);
    try {
      enviarParaTmux(infoSessao.sessao, {
        texto: comando,
        enviarEnter: payload.enviarEnter !== false,
      });
    } catch (err) {
      const msg = sanitizarTexto(err instanceof Error ? err.message : 'Falha ao enviar comando ao tmux.', 240);
      throw new ErroComandoMobile(400, msg);
    }
    const msg = enviarMensagemMural(projeto.slug, {
      de: 'operador-mobile',
      para: infoSessao.sessao,
      tipo: 'COORDENACAO',
      assunto: titulo ? `COMANDO_MOBILE_TMUX: ${titulo}` : `COMANDO_MOBILE_TMUX: ${infoSessao.sessao}`,
      corpo: comando,
    });
    sincronizarNotaVivaObsidian(projeto.slug, 'comando-mobile-tmux');
    return {
      ok: true,
      modo: 'tmux',
      projetoSlug: projeto.slug,
      sessao: infoSessao.sessao,
      sessaoCriada: infoSessao.criada,
      mensagemId: msg.id,
      resumo: `Enviado para sessão tmux ${infoSessao.sessao}${infoSessao.criada ? ' (nova)' : ''}.`,
    };
  }

  if (slugSolicitado === 'todos') {
    throw new ErroComandoMobile(400, 'Selecione um projeto específico para iniciar conversa.');
  }
  const projeto = resolverProjetoAlvo(slugSolicitado, projetoAtivoPadrao);
  const assunto = titulo || sanitizarTexto(comando, 120);
  const msg = enviarMensagemMural(projeto.slug, {
    de: 'operador-mobile',
    para: para || 'orquestrador',
    tipo: 'CONTEXTO',
    assunto,
    corpo: comando,
  });
  sincronizarNotaVivaObsidian(projeto.slug, 'comando-mobile-conversa');

  const desejaPack = Boolean(payload.incluirContextPack);
  let contextPackIncluido = false;
  let promptFinal = comando;
  if (desejaPack && antigravityCreateDisponivelNoProcesso()) {
    try {
      const pack = montarContextPack(projeto.slug, {
        consulta: [titulo, comando].filter(Boolean).join(' ').slice(0, 400),
        limiteTokens: 1200,
      });
      const bloco = sanitizarTexto(pack.resumoTexto, 3500);
      if (bloco) {
        promptFinal = `${comando}\n\n---\nContext Pack (${projeto.slug}):\n${bloco}`.slice(
          0,
          LIMITE_PROMPT_TOTAL,
        );
        contextPackIncluido = true;
      }
    } catch {
    }
  }

  const resConv = await criarConversaAntigravity(promptFinal, titulo || undefined);
  if (resConv.criada) {
    return {
      ok: true,
      modo: 'conversa',
      projetoSlug: projeto.slug,
      mensagemId: msg.id,
      conversaCriada: true,
      ...(resConv.conversationId ? { conversationId: resConv.conversationId } : {}),
      contextPackIncluido,
      resumo: `Conversa iniciada${resConv.conversationId ? ` (${resConv.conversationId.slice(0, 8)})` : ''} e registrada no mural.`,
    };
  }
  return {
    ok: true,
    modo: 'conversa',
    projetoSlug: projeto.slug,
    mensagemId: msg.id,
    conversaCriada: false,
    contextPackIncluido,
    aviso: resConv.aviso,
    resumo: `Diretriz ${msg.id} persistida no mural e nota viva.`,
  };
}
