import type { Readable, Writable } from 'node:stream';
import {
  atualizarOrdem,
  auditarContexto,
  buscarMemoriaProjeto,
  carregarEstadoProjeto,
  consultarPar,
  despacharOrdem,
  enviarMensagemMural,
  gerarPainelCoreConsolidado,
  gerarRelatorioFinOps,
  lerDocumentoSeguro,
  listarDocumentosProjeto,
  listarProjetosAnexados,
  montarContextPack,
  pedirAprovacao,
  propagarDoCoreParaProjetos,
  sincronizarNotaVivaObsidian,
  verificarRegras,
  type Complexidade,
  type EstadoOrdem,
  type TipoAprovacao,
  type TipoDestinoConsultaPar,
  type TipoMensagemMural,
} from '@vitral/core';

export interface DefinicaoToolMcp {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
  };
}

export const TOOLS_MCP: DefinicaoToolMcp[] = [
  {
    name: 'vitral_listar_projetos',
    description: 'Lista todos os projetos anexados ao Vitral e indica qual está ativo.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'vitral_estado_projeto',
    description: 'Retorna resumo executivo do estado de um projeto (nós, ordens ativas, APRs pendentes, mural e regras).',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional; usa o projeto ativo se omitido).' },
      },
    },
  },
  {
    name: 'vitral_listar_ordens',
    description: 'Lista as ordens ORD de um projeto com filtro opcional por status ou time.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
        status: { type: 'string', description: 'Filtrar por status da ordem.' },
        timeId: { type: 'string', description: 'Filtrar por identificador do time.' },
      },
    },
  },
  {
    name: 'vitral_despachar_ordem',
    description: 'Despacha uma nova ordem ORD para um time, verificando colisões de repositório.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
        titulo: { type: 'string', description: 'Título objetivo da ordem.' },
        timeId: { type: 'string', description: 'Identificador do time (ex.: time-a).' },
        complexidade: { type: 'string', enum: ['baixa', 'media', 'alta'] },
        repositorios: { type: 'array', items: { type: 'string' } },
        escopo: { type: 'string', description: 'Escopo e critérios de pronto da ordem.' },
        branch: { type: 'string' },
        worktree: { type: 'string' },
        forcar: { type: 'boolean' },
      },
      required: ['titulo'],
    },
  },
  {
    name: 'vitral_atualizar_ordem',
    description: 'Atualiza status, etapa, PR, testes ou nota de uma ordem ORD existente.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
        ordemId: { type: 'string', description: 'ID da ordem (ex.: ORD-0001).' },
        status: {
          type: 'string',
          enum: ['rascunho', 'despachada', 'aceita', 'em_andamento', 'em_revisao', 'bloqueada', 'concluida', 'cancelada'],
        },
        etapa: { type: 'number' },
        pr: { type: 'string' },
        testes: { type: 'string' },
        nota: { type: 'string' },
        autor: { type: 'string' },
        colisaoMitigada: { type: 'boolean' },
      },
      required: ['ordemId'],
    },
  },
  {
    name: 'vitral_pedir_apr',
    description: 'Registra um pedido de aprovação humana APR (aprovação continua exclusiva da UI/CLI).',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
        de: { type: 'string', description: 'Origem da solicitação (ex.: time-a ou orquestrador).' },
        titulo: { type: 'string', description: 'Título claro do pedido de aprovação.' },
        tipo: { type: 'string', enum: ['MERGE', 'ARQUITETURA', 'RELEASE', 'PRODUTO', 'INFRA', 'OUTRO'] },
        ordemId: { type: 'string' },
        detalhes: { type: 'string' },
        impacto: { type: 'string' },
        recomendacao: { type: 'string' },
      },
      required: ['de', 'titulo'],
    },
  },
  {
    name: 'vitral_mural_enviar',
    description: 'Publica uma mensagem coordenada no Mural Inter-Times do projeto.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
        de: { type: 'string' },
        para: { type: 'string' },
        tipo: { type: 'string', enum: ['ORDEM', 'APROVACAO', 'REGRA', 'COORDENACAO', 'HANDOFF', 'CONTEXTO'] },
        assunto: { type: 'string' },
        corpo: { type: 'string' },
      },
      required: ['de', 'assunto'],
    },
  },
  {
    name: 'vitral_buscar_conhecimento',
    description: 'Busca notas Markdown via índice SQLite FTS5 isolado por projeto com ranking BM25 e decaimento temporal.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
        consulta: { type: 'string', description: 'Termo ou frase a pesquisar.' },
        limite: { type: 'number', description: 'Quantidade máxima de notas (padrão 8, máximo 20).' },
      },
      required: ['consulta'],
    },
  },
  {
    name: 'vitral_context_pack',
    description: 'Monta pacote cirúrgico de contexto em Markdown (regras, notas relevantes FTS5 e conexões) para uma ORD ou consulta.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
        ordemId: { type: 'string', description: 'ID da ordem ORD para focar contexto.' },
        consulta: { type: 'string', description: 'Termo complementar de foco.' },
        limiteTokens: { type: 'number', description: 'Orçamento aproximado de tokens (padrão 2000).' },
      },
    },
  },
  {
    name: 'vitral_sincronizar_obsidian',
    description: 'Atualiza a nota viva de estado operacional do projeto no vault Obsidian configurado.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
        todos: { type: 'boolean', description: 'Quando true, sincroniza todos os projetos anexados.' },
      },
    },
  },
  {
    name: 'vitral_finops_resumo',
    description: 'Retorna resumo FinOps de custo estimado, economia de cache e recomendações de calibração do projeto.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
      },
    },
  },
  {
    name: 'vitral_core_painel',
    description: 'Retorna visão consolidada do ecossistema pelo projeto Core (FinOps global, APRs pendentes e rastreio de sync das propagações).',
    inputSchema: {
      type: 'object',
      properties: {
        projetoCore: { type: 'string', description: 'Slug do projeto Core (opcional; usa o primeiro projeto Core anexado).' },
      },
    },
  },
  {
    name: 'vitral_core_propagar',
    description: 'Propaga regra ou diretriz do projeto Core para projetos satélites via topologia estrela estrita (sem comunicação direta entre satélites).',
    inputSchema: {
      type: 'object',
      properties: {
        projetoCore: { type: 'string', description: 'Slug do projeto Core (opcional).' },
        destinos: { type: 'array', items: { type: 'string' }, description: 'Slugs dos satélites alvo (opcional; todos se omitido).' },
        assunto: { type: 'string', description: 'Título ou resumo da regra/diretriz.' },
        corpo: { type: 'string', description: 'Contexto detalhado opcional.' },
        publicarRegra: { type: 'boolean', description: 'Quando true, publica nova versão de regra (vN) nos satélites.' },
      },
      required: ['assunto'],
    },
  },
  {
    name: 'vitral_verificar_regras',
    description: 'Verifica hash SHA-256 curto das regras, deriva de sincronização entre nós e cabeçalhos vN duplicados no changelog.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
      },
    },
  },
  {
    name: 'vitral_auditar_contexto',
    description: 'Audita telemetria de tokens por nó contra os limiares padrão (250k núcleo ocioso, 350k orquestrador, 450k time com Swarm).',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
      },
    },
  },
  {
    name: 'vitral_consultar_par',
    description: 'Executa consulta P2P controlada (max 1 turno para núcleo, 2 turnos entre times), bloqueando alteração de escopo/APR.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Slug do projeto (opcional).' },
        de: { type: 'string', description: 'Identificador do nó de origem.' },
        para: { type: 'string', description: 'Identificador do nó de destino.' },
        tipoDestino: { type: 'string', enum: ['nucleo', 'time'] },
        assunto: { type: 'string', description: 'Assunto objetivo da consulta.' },
        mensagem: { type: 'string', description: 'Pergunta ou resposta técnica.' },
        threadId: { type: 'string', description: 'Identificador opcional da thread existente.' },
      },
      required: ['de', 'para', 'tipoDestino', 'assunto', 'mensagem'],
    },
  },
];

function resolverProjetoSlug(slugExplicito?: unknown): string {
  if (typeof slugExplicito === 'string' && slugExplicito.trim()) {
    return slugExplicito.trim();
  }
  const { projetoAtivo, projetos } = listarProjetosAnexados();
  if (projetoAtivo) return projetoAtivo;
  if (projetos.length > 0) return projetos[0].slug;
  throw new Error('Nenhum projeto anexado ao Vitral.');
}

function buscarConhecimentoProjeto(slug: string, consulta: string, limiteBruto?: unknown) {
  const limite = Math.max(1, Math.min(20, typeof limiteBruto === 'number' && Number.isFinite(limiteBruto) ? limiteBruto : 8));
  const resultados = buscarMemoriaProjeto(slug, consulta, { limite, reindexar: true });
  return {
    projeto: slug,
    consulta,
    totalEncontrados: resultados.length,
    resultados,
  };
}

function executarFerramentaMcp(nome: string, args: Record<string, unknown>): unknown {
  if (nome === 'vitral_listar_projetos') {
    return listarProjetosAnexados();
  }

  if (nome === 'vitral_estado_projeto') {
    const slug = resolverProjetoSlug(args.projeto);
    const est = carregarEstadoProjeto(slug);
    return {
      projeto: est.manifesto.projeto,
      ultimaVersaoRegras: est.registro.ultimaVersaoRegras,
      nos: est.registro.nos,
      ordensAtivas: est.ordens.filter(o => o.status !== 'concluida' && o.status !== 'cancelada'),
      aprovacoesPendentes: est.aprovacoes.filter(a => a.status === 'pendente'),
      muralRecente: est.mural.slice(0, 10),
      alertas: est.alertas,
    };
  }

  if (nome === 'vitral_listar_ordens') {
    const slug = resolverProjetoSlug(args.projeto);
    const est = carregarEstadoProjeto(slug);
    let ordens = est.ordens;
    if (typeof args.status === 'string' && args.status.trim()) {
      const s = args.status.trim();
      ordens = ordens.filter(o => o.status === s);
    }
    if (typeof args.timeId === 'string' && args.timeId.trim()) {
      const t = args.timeId.trim();
      ordens = ordens.filter(o => o.timeId === t);
    }
    return { projeto: slug, total: ordens.length, ordens };
  }

  if (nome === 'vitral_despachar_ordem') {
    const slug = resolverProjetoSlug(args.projeto);
    const titulo = typeof args.titulo === 'string' ? args.titulo.trim() : '';
    if (!titulo) throw new Error('Informe titulo para despachar ordem.');
    const repositorios = Array.isArray(args.repositorios)
      ? args.repositorios.filter((r): r is string => typeof r === 'string')
      : undefined;
    return despacharOrdem(slug, {
      titulo,
      timeId: typeof args.timeId === 'string' ? args.timeId : undefined,
      complexidade: typeof args.complexidade === 'string' ? (args.complexidade as Complexidade) : undefined,
      repositorios,
      escopo: typeof args.escopo === 'string' ? args.escopo : undefined,
      branch: typeof args.branch === 'string' ? args.branch : undefined,
      worktree: typeof args.worktree === 'string' ? args.worktree : undefined,
      forcar: Boolean(args.forcar),
    });
  }

  if (nome === 'vitral_atualizar_ordem') {
    const slug = resolverProjetoSlug(args.projeto);
    const ordemId = typeof args.ordemId === 'string' ? args.ordemId.trim() : '';
    if (!ordemId) throw new Error('Informe ordemId.');
    return atualizarOrdem(slug, ordemId, {
      status: typeof args.status === 'string' ? (args.status as EstadoOrdem) : undefined,
      etapa: typeof args.etapa === 'number' ? args.etapa : undefined,
      pr: typeof args.pr === 'string' ? args.pr : undefined,
      testes: typeof args.testes === 'string' ? args.testes : undefined,
      nota: typeof args.nota === 'string' ? args.nota : undefined,
      autor: typeof args.autor === 'string' ? args.autor : undefined,
      colisaoMitigada: typeof args.colisaoMitigada === 'boolean' ? args.colisaoMitigada : undefined,
    });
  }

  if (nome === 'vitral_pedir_apr') {
    const slug = resolverProjetoSlug(args.projeto);
    const de = typeof args.de === 'string' ? args.de.trim() : '';
    const titulo = typeof args.titulo === 'string' ? args.titulo.trim() : '';
    if (!de || !titulo) throw new Error('Informe de e titulo para pedir APR.');
    return pedirAprovacao(slug, {
      de,
      titulo,
      tipo: typeof args.tipo === 'string' ? (args.tipo as TipoAprovacao) : undefined,
      ordemId: typeof args.ordemId === 'string' ? args.ordemId : undefined,
      detalhes: typeof args.detalhes === 'string' ? args.detalhes : undefined,
      impacto: typeof args.impacto === 'string' ? args.impacto : undefined,
      recomendacao: typeof args.recomendacao === 'string' ? args.recomendacao : undefined,
    });
  }

  if (nome === 'vitral_mural_enviar') {
    const slug = resolverProjetoSlug(args.projeto);
    const de = typeof args.de === 'string' ? args.de.trim() : '';
    const assunto = typeof args.assunto === 'string' ? args.assunto.trim() : '';
    if (!de || !assunto) throw new Error('Informe de e assunto para enviar mensagem no mural.');
    return enviarMensagemMural(slug, {
      de,
      para: typeof args.para === 'string' ? args.para : undefined,
      tipo: typeof args.tipo === 'string' ? (args.tipo as TipoMensagemMural) : undefined,
      assunto,
      corpo: typeof args.corpo === 'string' ? args.corpo : undefined,
    });
  }

  if (nome === 'vitral_buscar_conhecimento') {
    const slug = resolverProjetoSlug(args.projeto);
    const consulta = typeof args.consulta === 'string' ? args.consulta.trim() : '';
    if (!consulta) throw new Error('Informe consulta para buscar conhecimento.');
    return buscarConhecimentoProjeto(slug, consulta, args.limite);
  }

  if (nome === 'vitral_context_pack') {
    const slug = resolverProjetoSlug(args.projeto);
    return montarContextPack(slug, {
      ordemId: typeof args.ordemId === 'string' ? args.ordemId : undefined,
      consulta: typeof args.consulta === 'string' ? args.consulta : undefined,
      limiteTokens: typeof args.limiteTokens === 'number' ? args.limiteTokens : undefined,
    });
  }

  if (nome === 'vitral_sincronizar_obsidian') {
    if (args.todos) {
      const { projetos } = listarProjetosAnexados();
      return {
        resultados: projetos.map(p => sincronizarNotaVivaObsidian(p.slug, 'mcp')),
      };
    }
    const slug = resolverProjetoSlug(args.projeto);
    return sincronizarNotaVivaObsidian(slug, 'mcp');
  }

  if (nome === 'vitral_finops_resumo') {
    const slug = resolverProjetoSlug(args.projeto);
    const rel = gerarRelatorioFinOps(slug);
    return {
      projeto: rel.projeto,
      geradoEm: rel.geradoEm,
      totalTokensEntrada: rel.totalTokensEntrada,
      totalTokensSaida: rel.totalTokensSaida,
      totalTokensCache: rel.totalTokensCache,
      taxaCacheMediaPct: rel.taxaCacheMediaPct,
      custoTotalEstimadoUsd: rel.custoTotalEstimadoUsd,
      economiaCacheEstimadaUsd: rel.economiaCacheEstimadaUsd,
      porNo: rel.porNo,
      recomendacoes: rel.recomendacoes,
    };
  }

  if (nome === 'vitral_core_painel') {
    const projetoCore = typeof args.projetoCore === 'string' && args.projetoCore.trim() ? args.projetoCore.trim() : undefined;
    return gerarPainelCoreConsolidado(projetoCore);
  }

  if (nome === 'vitral_core_propagar') {
    const { projetos } = listarProjetosAnexados();
    const coreSlug =
      (typeof args.projetoCore === 'string' && args.projetoCore.trim()) ||
      projetos.find(p => p.ehCore)?.slug ||
      '';
    if (!coreSlug) {
      throw new Error('Nenhum projeto Core anexado ao Vitral.');
    }
    const assunto = typeof args.assunto === 'string' ? args.assunto.trim() : '';
    if (!assunto) throw new Error('Informe assunto para propagação via Core.');
    const destinos = Array.isArray(args.destinos)
      ? args.destinos.filter((d): d is string => typeof d === 'string' && Boolean(d.trim()))
      : undefined;
    return propagarDoCoreParaProjetos(coreSlug, {
      destinos,
      assunto,
      corpo: typeof args.corpo === 'string' ? args.corpo : undefined,
      publicarRegra: Boolean(args.publicarRegra),
    });
  }

  if (nome === 'vitral_verificar_regras') {
    const slug = resolverProjetoSlug(args.projeto);
    return verificarRegras(slug);
  }

  if (nome === 'vitral_auditar_contexto') {
    const slug = resolverProjetoSlug(args.projeto);
    return auditarContexto(slug);
  }

  if (nome === 'vitral_consultar_par') {
    const slug = resolverProjetoSlug(args.projeto);
    return consultarPar({
      slug,
      de: typeof args.de === 'string' ? args.de : '',
      para: typeof args.para === 'string' ? args.para : '',
      tipoDestino: typeof args.tipoDestino === 'string' ? (args.tipoDestino as TipoDestinoConsultaPar) : 'nucleo',
      assunto: typeof args.assunto === 'string' ? args.assunto : '',
      mensagem: typeof args.mensagem === 'string' ? args.mensagem : '',
      threadId: typeof args.threadId === 'string' ? args.threadId : undefined,
    });
  }

  throw new Error(`Ferramenta desconhecida ou não autorizada via MCP: ${nome}`);
}

function listarRecursosMcp() {
  const { projetos } = listarProjetosAnexados();
  const recursos: Array<{ uri: string; name: string; description: string; mimeType: string }> = [
    {
      uri: 'vitral://projetos',
      name: 'Índice de Projetos Vitral',
      description: 'Lista de todos os projetos anexados e projeto ativo.',
      mimeType: 'application/json',
    },
  ];
  for (const p of projetos) {
    recursos.push(
      {
        uri: `vitral://projeto/${p.slug}/estado`,
        name: `${p.nome} — Estado Vivo`,
        description: `Estado completo de nós, ordens, APRs e mural do projeto ${p.slug}.`,
        mimeType: 'application/json',
      },
      {
        uri: `vitral://projeto/${p.slug}/grafo`,
        name: `${p.nome} — Grafo Obsidian`,
        description: `Lista de documentos Markdown, tags e wikilinks de ${p.slug}.`,
        mimeType: 'application/json',
      },
    );
  }
  return recursos;
}

function lerRecursoMcp(uri: string) {
  if (uri === 'vitral://projetos') {
    return {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify(listarProjetosAnexados(), null, 2),
        },
      ],
    };
  }
  const match = /^vitral:\/\/projeto\/([^/]+)\/(estado|grafo)$/.exec(uri);
  if (!match) {
    throw new Error(`Recurso não encontrado: ${uri}`);
  }
  const slug = decodeURIComponent(match[1]);
  const tipo = match[2];
  const payload =
    tipo === 'estado'
      ? carregarEstadoProjeto(slug)
      : listarDocumentosProjeto(slug).filter(d => d.extensao === '.md');
  return {
    contents: [
      {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export function processarMensagemMcp(msg: unknown): JsonRpcResponse | null {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Requisição JSON-RPC inválida.' },
    };
  }

  const req = msg as Partial<JsonRpcRequest>;
  const id = req.id ?? null;
  const method = typeof req.method === 'string' ? req.method : '';

  if (!method) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Método JSON-RPC ausente.' },
    };
  }

  if (method.startsWith('notifications/') || req.id === undefined) {
    return null;
  }

  try {
    if (method === 'initialize') {
      const protocolVersion =
        typeof req.params?.protocolVersion === 'string' && req.params.protocolVersion.trim()
          ? req.params.protocolVersion.trim()
          : '2025-03-26';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: {},
            resources: {},
          },
          serverInfo: {
            name: 'vitral-mcp',
            version: '2.0.0',
          },
        },
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: TOOLS_MCP } };
    }

    if (method === 'tools/call') {
      const nome = typeof req.params?.name === 'string' ? req.params.name : '';
      const args =
        req.params?.arguments && typeof req.params.arguments === 'object' && !Array.isArray(req.params.arguments)
          ? (req.params.arguments as Record<string, unknown>)
          : {};
      try {
        const res = executarFerramentaMcp(nome, args);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
          },
        };
      } catch (errTool) {
        const erroMsg = errTool instanceof Error ? errTool.message : String(errTool);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: erroMsg }],
          },
        };
      }
    }

    if (method === 'resources/list') {
      return { jsonrpc: '2.0', id, result: { resources: listarRecursosMcp() } };
    }

    if (method === 'resources/read') {
      const uri = typeof req.params?.uri === 'string' ? req.params.uri : '';
      return { jsonrpc: '2.0', id, result: lerRecursoMcp(uri) };
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Método não suportado: ${method}` },
    };
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
    };
  }
}

export function iniciarServidorMcpStdio(
  input: Readable = process.stdin,
  output: Writable = process.stdout,
): { parar: () => void } {
  let buffer = Buffer.alloc(0);

  const responder = (rawJson: string) => {
    try {
      const parsed = JSON.parse(rawJson);
      const resposta = processarMensagemMcp(parsed);
      if (resposta) {
        output.write(`${JSON.stringify(resposta)}\n`);
      }
    } catch {
      const errResp: JsonRpcResponse = {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Erro de parse JSON.' },
      };
      output.write(`${JSON.stringify(errResp)}\n`);
    }
  };

  const consumirBuffer = () => {
    while (buffer.length > 0) {
      const prefixo = buffer.subarray(0, 32).toString('utf8');
      if (/^Content-Length:\s*\d+/i.test(prefixo)) {
        const sepIdx = buffer.indexOf('\r\n\r\n');
        const sepLen = sepIdx >= 0 ? 4 : buffer.indexOf('\n\n') >= 0 ? 2 : 0;
        const headerEnd = sepIdx >= 0 ? sepIdx : buffer.indexOf('\n\n');
        if (headerEnd < 0) break;
        const cabecalho = buffer.subarray(0, headerEnd).toString('utf8');
        const matchLen = /Content-Length:\s*(\d+)/i.exec(cabecalho);
        if (!matchLen) {
          buffer = buffer.subarray(headerEnd + sepLen);
          continue;
        }
        const tamanhoCorpo = Number.parseInt(matchLen[1], 10);
        const inicioCorpo = headerEnd + sepLen;
        if (buffer.length < inicioCorpo + tamanhoCorpo) break;
        const corpo = buffer.subarray(inicioCorpo, inicioCorpo + tamanhoCorpo).toString('utf8');
        buffer = buffer.subarray(inicioCorpo + tamanhoCorpo);
        if (corpo.trim()) responder(corpo);
        continue;
      }

      const nlIdx = buffer.indexOf('\n');
      if (nlIdx < 0) break;
      const linha = buffer.subarray(0, nlIdx).toString('utf8').trim();
      buffer = buffer.subarray(nlIdx + 1);
      if (linha) responder(linha);
    }
  };

  const onData = (chunk: Buffer | string) => {
    const piece = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
    buffer = Buffer.concat([buffer, piece]);
    consumirBuffer();
  };

  input.on('data', onData);

  return {
    parar: () => {
      input.off('data', onData);
    },
  };
}
