import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  carregarEstadoProjeto,
  enviarMensagemMural,
  listarProjetosAnexados,
  resolverBaseFederacao,
} from './federacao.js';
import { lerTelemetriaTranscriptConversa } from './live-state.js';
import { obterCaminhosProjeto } from './paths.js';
import {
  agoraIso,
  comLockArquivoSync,
  escreverAtomicoUtf8,
  lerJson,
  lerTexto,
  sanitizarTexto,
} from './store.js';
import { enfileirarEventoTransporte } from './transporte.js';
import type { ConsumoTokensNo, EstadoExecucaoNo, NoEquipe } from './types.js';

export type RecomendacaoContexto = 'ok' | 'sugerir-compact' | 'rotacionar';

export type TipoDestinoConsultaPar = 'nucleo' | 'time';

export interface LimiaresContexto {
  nucleo: number;
  orquestrador: number;
  time: number;
}

export const LIMIARES_CONTEXTO_PADRAO: LimiaresContexto = {
  nucleo: 250_000,
  orquestrador: 350_000,
  time: 450_000,
};

export interface NoDesincronizado {
  id: string;
  nome: string;
  syncRegras: string;
  versaoVigente: string;
  estado: EstadoExecucaoNo;
}

export interface RelatorioVerificacaoRegras {
  projeto: string;
  ok: boolean;
  ultimaVersaoRegras: string;
  hashRegrasVigente: string;
  arquivoChangelog: string;
  duplicados: string[];
  nosDesincronizados: NoDesincronizado[];
  alertas: string[];
  verificadoEm: string;
}

export interface ItemAuditoriaContexto {
  id: string;
  nome: string;
  tipo: NoEquipe['tipo'];
  estado: EstadoExecucaoNo;
  comSwarm: boolean;
  tokensEntrada: number;
  tokensSaida: number;
  tokensCache: number;
  tokensConsiderados: number;
  limiar: number;
  recomendacao: RecomendacaoContexto;
  motivo: string;
}

export interface RelatorioAuditoriaContexto {
  projeto: string;
  geradoEm: string;
  limiares: LimiaresContexto;
  totalAlertas: number;
  nos: ItemAuditoriaContexto[];
}

export interface ParametrosConsultaPar {
  slug?: string;
  de: string;
  para: string;
  tipoDestino: TipoDestinoConsultaPar;
  assunto: string;
  mensagem: string;
  threadId?: string;
}

export interface ResultadoConsultaPar {
  threadId: string;
  de: string;
  para: string;
  tipoDestino: TipoDestinoConsultaPar;
  turnoAtual: number;
  maxTurnos: number;
  envelopeId: string;
  mensagemMuralId: string;
  caminhoInbox: string;
}

interface RegistroThreadP2P {
  threadId: string;
  tipoDestino: TipoDestinoConsultaPar;
  deInicial: string;
  paraInicial: string;
  turnos: number;
  maxTurnos: number;
  criadaEm: string;
  atualizadaEm: string;
}

interface IndiceThreadsP2P {
  threads: Record<string, RegistroThreadP2P>;
}

const REGEX_IDENTIFICADOR = /^[a-zA-Z0-9._-]{1,64}$/;
const REGEX_THREAD = /^[a-zA-Z0-9._-]{1,80}$/;

const PADROES_BLOQUEIO_P2P: RegExp[] = [
  /\b(?:alterar|mudar|modificar|ampliar|reduzir|trocar|redefinir|expandir)\s+(?:o\s+|a\s+|os\s+|as\s+)?(?:escopo|criterio|criterios|apr|aprovacao|trava|repositorio|repo|branch\s+base|prioridade)\b/,
  /\b(?:aprovar|aprova|rejeitar|rejeita|decidir|decide|cancelar|fechar|forcar|forca|burlar|ignorar|pular|bypass)\s+(?:a\s+|o\s+|uma?\s+)?(?:apr|apr-\d+|aprovacao|trava|colisao|regra)\b/,
  /\b(?:novo\s+escopo|escopo\s+alterado|mudanca\s+de\s+escopo|alteracao\s+de\s+escopo|pedir\s+apr|abrir\s+apr|criar\s+apr|responder\s+apr|merge\s+sem\s+apr|forcar\s+merge|colisao_repo|--forcar)\b/,
];

function resolverSlugAlvo(slugExplicito?: string): string {
  const limpo = slugExplicito?.trim();
  if (limpo) return limpo;
  const { projetoAtivo, projetos } = listarProjetosAnexados();
  if (projetoAtivo) return projetoAtivo;
  if (projetos.length > 0) return projetos[0].slug;
  throw new Error('Nenhum projeto anexado ao Vitral.');
}

function normalizarParaDeteccao(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function detectarCabecalhosVersaoDuplicados(conteudo: string): {
  duplicados: string[];
  contagem: Map<string, number>;
} {
  const contagem = new Map<string, number>();
  const linhas = conteudo.replace(/\r\n/g, '\n').split('\n');
  let emBlocoCodigo = false;
  for (const linha of linhas) {
    const trimmed = linha.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      emBlocoCodigo = !emBlocoCodigo;
      continue;
    }
    if (emBlocoCodigo) continue;
    const match = /^##\s+(v\d+)\b/i.exec(trimmed);
    if (!match) continue;
    const versao = match[1].toLowerCase();
    contagem.set(versao, (contagem.get(versao) ?? 0) + 1);
  }
  const duplicados = Array.from(contagem.entries())
    .filter(([, total]) => total > 1)
    .map(([versao]) => versao)
    .sort((a, b) => Number.parseInt(a.slice(1), 10) - Number.parseInt(b.slice(1), 10));
  return { duplicados, contagem };
}

export function verificarRegras(slugProjeto?: string): RelatorioVerificacaoRegras {
  const slug = resolverSlugAlvo(slugProjeto);
  const estado = carregarEstadoProjeto(slug);
  const fed = resolverBaseFederacao(slug);
  const arquivoChangelog =
    fed.ehExterna && existsSync(fed.regrasChangelog)
      ? fed.regrasChangelog
      : fed.caminhosInternos.regrasChangelog;
  const arquivoRegistro =
    fed.ehExterna && existsSync(fed.registroTimes)
      ? fed.registroTimes
      : fed.caminhosInternos.registroTimes;

  const conteudoChangelog = lerTexto(arquivoChangelog, '').replace(/\r\n/g, '\n');
  const ultimaVersaoRegras = estado.registro.ultimaVersaoRegras;
  const hashRegrasVigente = createHash('sha256')
    .update(`${ultimaVersaoRegras}\n${conteudoChangelog.trim()}`)
    .digest('hex')
    .slice(0, 12);

  const { duplicados, contagem } = detectarCabecalhosVersaoDuplicados(conteudoChangelog);
  const nosDesincronizados: NoDesincronizado[] = [];
  const alertas: string[] = [];

  for (const versao of duplicados) {
    alertas.push(
      `CABECALHO_DUPLICADO: ## ${versao} aparece ${contagem.get(versao) ?? 2}x em regras-changelog.md`,
    );
  }

  for (const no of estado.registro.nos) {
    if (no.estado === 'OFFLINE') continue;
    if (no.syncRegras !== ultimaVersaoRegras) {
      nosDesincronizados.push({
        id: no.id,
        nome: no.nome,
        syncRegras: no.syncRegras,
        versaoVigente: ultimaVersaoRegras,
        estado: no.estado,
      });
      alertas.push(
        `SYNC_ATRASADO: ${no.nome} (${no.id}) em ${no.syncRegras} (vigente: ${ultimaVersaoRegras})`,
      );
    }
  }

  const rawRegistro = lerJson<Record<string, unknown>>(arquivoRegistro, {});
  const hashRegistrado =
    typeof rawRegistro.hashRegrasVigente === 'string'
      ? rawRegistro.hashRegrasVigente.trim()
      : '';
  const hashDivergente = Boolean(hashRegistrado && hashRegistrado !== hashRegrasVigente);
  if (hashDivergente) {
    alertas.push(
      `HASH_DIVERGENTE: hash registrado ${hashRegistrado} difere de ${hashRegrasVigente}`,
    );
  }

  return {
    projeto: slug,
    ok: duplicados.length === 0 && nosDesincronizados.length === 0 && !hashDivergente,
    ultimaVersaoRegras,
    hashRegrasVigente,
    arquivoChangelog,
    duplicados,
    nosDesincronizados,
    alertas,
    verificadoEm: agoraIso(),
  };
}

function obterTokensNo(no: NoEquipe): ConsumoTokensNo | undefined {
  if (no.tokens) return no.tokens;
  if (no.conversationId) {
    return lerTelemetriaTranscriptConversa(no.conversationId)?.tokens;
  }
  return undefined;
}

export function auditarContexto(
  slugProjeto?: string,
  opcoes?: { nosVivos?: NoEquipe[]; limiares?: Partial<LimiaresContexto> },
): RelatorioAuditoriaContexto {
  const slug = resolverSlugAlvo(slugProjeto);
  const estado = carregarEstadoProjeto(slug);
  const limiares: LimiaresContexto = {
    nucleo: opcoes?.limiares?.nucleo ?? LIMIARES_CONTEXTO_PADRAO.nucleo,
    orquestrador: opcoes?.limiares?.orquestrador ?? LIMIARES_CONTEXTO_PADRAO.orquestrador,
    time: opcoes?.limiares?.time ?? LIMIARES_CONTEXTO_PADRAO.time,
  };
  const nosFonte = opcoes?.nosVivos ?? estado.registro.nos;

  const itens: ItemAuditoriaContexto[] = nosFonte.map(no => {
    const tokens = obterTokensNo(no);
    const tokensEntrada = Math.max(0, tokens?.entradaTotal ?? 0);
    const tokensSaida = Math.max(0, tokens?.saidaTotal ?? 0);
    const tokensCache = Math.max(0, tokens?.cacheLeituraTotal ?? 0);
    const tokensConsiderados = tokensEntrada + tokensSaida;
    const comSwarm = Boolean(no.swarmId);

    let limiar = limiares.time;
    let recomendacao: RecomendacaoContexto = 'ok';
    let motivo = 'Dentro do limite recomendado.';

    if (no.tipo === 'nucleo') {
      limiar = limiares.nucleo;
      if (no.estado !== 'OFFLINE' && tokensConsiderados > limiar) {
        if (no.estado !== 'RUNNING') {
          recomendacao = 'rotacionar';
          motivo = `Núcleo ocioso acima do limiar de ${Math.round(limiar / 1000)}k tokens.`;
        } else {
          motivo = 'Núcleo em execução; aguardar conclusão para rotacionar.';
        }
      }
    } else if (no.tipo === 'orquestrador') {
      limiar = limiares.orquestrador;
      if (no.estado !== 'OFFLINE' && tokensConsiderados > limiar) {
        recomendacao = 'sugerir-compact';
        motivo = `Orquestrador acima do limiar de ${Math.round(limiar / 1000)}k tokens; salvar checkpoint e sugerir /compact.`;
      }
    } else {
      limiar = limiares.time;
      if (no.estado !== 'OFFLINE' && tokensConsiderados > limiar) {
        if (no.estado !== 'RUNNING') {
          recomendacao = 'sugerir-compact';
          motivo = `Time ocioso acima do limiar de ${Math.round(limiar / 1000)}k tokens; sugerir /compact antes da próxima onda.`;
        } else {
          motivo = 'Time em execução; aguardar pausa para sugerir /compact.';
        }
      }
    }

    return {
      id: no.id,
      nome: no.nome,
      tipo: no.tipo,
      estado: no.estado,
      comSwarm,
      tokensEntrada,
      tokensSaida,
      tokensCache,
      tokensConsiderados,
      limiar,
      recomendacao,
      motivo,
    };
  });

  const totalAlertas = itens.filter(i => i.recomendacao !== 'ok').length;

  return {
    projeto: slug,
    geradoEm: agoraIso(),
    limiares,
    totalAlertas,
    nos: itens,
  };
}

export function consultarPar(params: ParametrosConsultaPar): ResultadoConsultaPar {
  const slug = resolverSlugAlvo(params.slug);
  const de = String(params.de ?? '').trim();
  const para = String(params.para ?? '').trim();
  const tipoDestino = params.tipoDestino;
  const assuntoLimpo = sanitizarTexto(params.assunto ?? '', 200);
  const mensagemLimpa = sanitizarTexto(params.mensagem ?? '', 2000);

  if (!de || !para || !REGEX_IDENTIFICADOR.test(de) || !REGEX_IDENTIFICADOR.test(para)) {
    throw new Error('P2P_PARAMETRO_INVALIDO: informe identificadores válidos para "de" e "para".');
  }
  if (de === para) {
    throw new Error('P2P_PARAMETRO_INVALIDO: origem e destino não podem ser iguais.');
  }
  if (tipoDestino !== 'nucleo' && tipoDestino !== 'time') {
    throw new Error('P2P_PARAMETRO_INVALIDO: tipoDestino deve ser "nucleo" ou "time".');
  }
  if (!assuntoLimpo || !mensagemLimpa) {
    throw new Error('P2P_PARAMETRO_INVALIDO: informe assunto e mensagem para a consulta P2P.');
  }

  const textoDeteccao = normalizarParaDeteccao(`${params.assunto} ${params.mensagem}`);
  for (const padrao of PADROES_BLOQUEIO_P2P) {
    if (padrao.test(textoDeteccao)) {
      throw new Error(
        'P2P_ESCOPO_BLOQUEADO: consultas P2P não podem alterar escopo, travas de repositório ou APR; escale ao Orquestrador.',
      );
    }
  }

  const ts = agoraIso();
  const maxTurnosTipo = tipoDestino === 'nucleo' ? 1 : 2;
  const threadIdRaw = params.threadId?.trim();
  if (threadIdRaw && !REGEX_THREAD.test(threadIdRaw)) {
    throw new Error('P2P_PARAMETRO_INVALIDO: threadId inválido.');
  }
  const threadId =
    threadIdRaw ||
    `P2P-${ts.slice(0, 10).replace(/-/g, '')}-${createHash('sha256')
      .update(`${ts}|${de}|${para}|${assuntoLimpo}`)
      .digest('hex')
      .slice(0, 8)}`;

  const caminhos = obterCaminhosProjeto(slug);
  const arquivoThreads = join(caminhos.raizEstado, 'p2p-threads.json');

  const reserva = comLockArquivoSync(arquivoThreads, () => {
    const indice = lerJson<IndiceThreadsP2P>(arquivoThreads, { threads: {} });
    const threads =
      indice.threads && typeof indice.threads === 'object' ? indice.threads : {};
    const existente = threads[threadId];
    const maxTurnosEfetivo = existente
      ? Math.min(existente.maxTurnos, maxTurnosTipo)
      : maxTurnosTipo;
    const proximoTurno = existente ? existente.turnos + 1 : 1;

    if (proximoTurno > maxTurnosEfetivo) {
      throw new Error(
        `P2P_LIMITE_TURNOS: thread ${threadId} excedeu limite de ${maxTurnosEfetivo} turno(s) para destino "${existente?.tipoDestino ?? tipoDestino}". Escale ao Orquestrador.`,
      );
    }

    const atualizado: RegistroThreadP2P = existente
      ? {
          ...existente,
          turnos: proximoTurno,
          maxTurnos: maxTurnosEfetivo,
          atualizadaEm: ts,
        }
      : {
          threadId,
          tipoDestino,
          deInicial: de,
          paraInicial: para,
          turnos: proximoTurno,
          maxTurnos: maxTurnosEfetivo,
          criadaEm: ts,
          atualizadaEm: ts,
        };
    threads[threadId] = atualizado;
    escreverAtomicoUtf8(arquivoThreads, `${JSON.stringify({ threads }, null, 2)}\n`);
    return atualizado;
  });

  const envioInbox = enfileirarEventoTransporte(slug, {
    de,
    para,
    tipo: 'CONSULTA_P2P',
    assunto: assuntoLimpo,
    corpo: mensagemLimpa,
    metadados: {
      threadId: reserva.threadId,
      tipoDestino: reserva.tipoDestino,
      turnoAtual: reserva.turnos,
      maxTurnos: reserva.maxTurnos,
    },
  });

  const msgMural = enviarMensagemMural(slug, {
    de,
    para,
    tipo: 'COORDENACAO',
    assunto: `[P2P ${reserva.threadId} ${reserva.turnos}/${reserva.maxTurnos}] ${assuntoLimpo}`,
    corpo: mensagemLimpa,
  });

  return {
    threadId: reserva.threadId,
    de,
    para,
    tipoDestino: reserva.tipoDestino,
    turnoAtual: reserva.turnos,
    maxTurnos: reserva.maxTurnos,
    envelopeId: envioInbox.envelope.id,
    mensagemMuralId: msgMural.id,
    caminhoInbox: envioInbox.caminho,
  };
}
