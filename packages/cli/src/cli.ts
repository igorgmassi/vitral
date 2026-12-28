#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  anexarProjeto,
  atualizarOrdem,
  auditarContexto,
  avaliarGcWorktrees,
  buscarMemoriaProjeto,
  calcularTelemetriaOrdens,
  calibrarModeloNo,
  carregarEstadoProjeto,
  confirmarSyncRegra,
  consultarPar,
  definirProjetoAtivo,
  despacharOrdem,
  enviarMensagemMural,
  executarWatchdog,
  gerarResumoPainel,
  lerConfiguracaoGlobal,
  listarProjetosAnexados,
  montarContextPack,
  obterOuCriarTokenDispositivo,
  pedirAprovacao,
  propagarDoCoreParaProjetos,
  publicarRegra,
  registrarNo,
  responderAprovacao,
  rotacionarTokenDispositivo,
  sincronizarIndiceMemoriaProjeto,
  sincronizarNotaVivaObsidian,
  sugerirConexoesMemoria,
  verificarRegras,
  vincularFontesExternas,
  type Complexidade,
  type EstadoOrdem,
  type ModoManifesto,
  type PoliticaAutonomia,
  type StatusAprovacao,
  type TipoAdaptadorBoard,
  type TipoAprovacao,
  type TipoDestinoConsultaPar,
  type TipoMensagemMural,
} from '@vitral/core';

function resolverProjetoAlvo(slugExplicit?: string): string {
  if (slugExplicit) return slugExplicit;
  const { projetoAtivo, projetos } = listarProjetosAnexados();
  if (projetoAtivo) return projetoAtivo;
  if (projetos.length > 0) return projetos[0].slug;
  throw new Error('Nenhum projeto anexado. Execute: vitral attach --caminho .');
}

function textoAjuda(): string {
  return [
    'Vitral 3.0 — CLI de Equipe Genérica Multi-Times',
    '',
    'Comandos principais:',
    '  vitral attach [--caminho .] [--nome "..."] [--modo hibrido|externo] [--board local-markdown|github] [--autonomia local-apenas|pr-assistido] [--core]',
    '  vitral vincular [--projeto <slug>] [--federacao <pasta>] [--evidencias <pasta>] [--documentos <p1,p2>]',
    '  vitral projetos [--ativar <slug>]',
    '  vitral painel [--projeto <slug>]',
    '  vitral ordem despachar --titulo "..." [--time time-a] [--repos a,b] [--complexidade media] [--forcar]',
    '  vitral ordem atualizar --id ORD-0001 [--status em_andamento] [--etapa 3] [--nota "..."]',
    '  vitral ordem listar [--projeto <slug>]',
    '  vitral apr pedir --de time-a --titulo "..." [--tipo MERGE] [--ordem ORD-0001] [--recomendacao "..."]',
    '  vitral apr responder --id APR-0001 --decisao aprovada|rejeitada|ajustar [--nota "..."]',
    '  vitral apr listar [--todas]',
    '  vitral mural enviar --de orquestrador --assunto "..." [--para todos] [--tipo COORDENACAO]',
    '  vitral mural ler [--projeto <slug>]',
    '  vitral regra publicar --resumo "..." [--autor orquestrador]',
    '  vitral regra sync [--no time-a|todos]',
    '  vitral regras verificar [--projeto <slug>]',
    '  vitral contexto auditar [--projeto <slug>]',
    '  vitral consultar-par [--projeto <slug>] --de <no> --para <no> --tipo-destino <nucleo|time> --assunto "..." --mensagem "..." [--thread <id>]',
    '  vitral core propagar --assunto "..." [--para slug1,slug2] [--publicar-regra] [--corpo "..."]',
    '  vitral time registrar --id time-a --nome "Time A" [--modelo "Neon Medium"]',
    '  vitral time modelo --no time-a --modelo "Neon High"',
    '  vitral watchdog [--projeto <slug>]',
    '  vitral metricas [--projeto <slug>]',
    '  vitral gc [--projeto <slug>] [--executar]',
    '  vitral obsidian-sync [--projeto <slug>] [--todos]',
    '  vitral memoria <reindexar|buscar|context-pack|sugestoes> [--projeto <slug>] [--q "..."] [--ordem ORD-0001]',
    '  vitral auth token [--rotacionar]',
    '  vitral serve [--porta 5200] [--abrir]',
  ].join('\n');
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes('--ajuda') || argv.includes('--help') || argv.includes('-h')) {
    console.log(textoAjuda());
    return;
  }

  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    options: {
      projeto: { type: 'string', short: 'p' },
      caminho: { type: 'string', short: 'c' },
      nome: { type: 'string' },
      slug: { type: 'string' },
      modo: { type: 'string' },
      board: { type: 'string' },
      autonomia: { type: 'string' },
      ativar: { type: 'string' },
      titulo: { type: 'string' },
      time: { type: 'string' },
      repos: { type: 'string' },
      complexidade: { type: 'string' },
      escopo: { type: 'string' },
      forcar: { type: 'boolean' },
      id: { type: 'string' },
      status: { type: 'string' },
      etapa: { type: 'string' },
      pr: { type: 'string' },
      testes: { type: 'string' },
      nota: { type: 'string' },
      de: { type: 'string' },
      para: { type: 'string' },
      tipo: { type: 'string' },
      ordem: { type: 'string' },
      detalhes: { type: 'string' },
      recomendacao: { type: 'string' },
      decisao: { type: 'string' },
      todas: { type: 'boolean' },
      assunto: { type: 'string' },
      corpo: { type: 'string' },
      resumo: { type: 'string' },
      autor: { type: 'string' },
      no: { type: 'string' },
      modelo: { type: 'string' },
      porta: { type: 'string' },
      abrir: { type: 'boolean' },
      federacao: { type: 'string' },
      evidencias: { type: 'string' },
      documentos: { type: 'string' },
      executar: { type: 'boolean' },
      q: { type: 'string' },
      limite: { type: 'string' },
      tokens: { type: 'string' },
      rotacionar: { type: 'boolean' },
      core: { type: 'boolean' },
      'publicar-regra': { type: 'boolean' },
      'tipo-destino': { type: 'string' },
      mensagem: { type: 'string' },
      thread: { type: 'string' },
    },
  });

  const [cmd, sub] = positionals;

  if (cmd === 'attach') {
    const caminhoRaiz = resolve(String(values.caminho ?? process.cwd()));
    const res = anexarProjeto({
      caminhoRaiz,
      nome: values.nome ? String(values.nome) : undefined,
      slug: values.slug ? String(values.slug) : undefined,
      modo: (values.modo as ModoManifesto | undefined) ?? 'hibrido',
      adaptador: values.board as TipoAdaptadorBoard | undefined,
      autonomia: values.autonomia as PoliticaAutonomia | undefined,
      ehCore: Boolean(values.core),
    });
    console.log(
      `Projeto anexado: ${res.entrada.nome} (${res.entrada.slug}) | modo=${res.entrada.modoManifesto} | manifesto=${res.entrada.caminhoManifesto}`,
    );
    return;
  }

  if (cmd === 'vincular') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    const docsList =
      values.documentos !== undefined
        ? String(values.documentos)
            .split(',')
            .map(s => s.trim())
            .filter(Boolean)
            .map(s => resolve(s))
        : undefined;
    const manifesto = vincularFontesExternas(slug, {
      ...(values.federacao !== undefined ? { pastaFederacao: values.federacao ? resolve(String(values.federacao)) : '' } : {}),
      ...(values.evidencias !== undefined ? { pastaEvidencias: values.evidencias ? resolve(String(values.evidencias)) : '' } : {}),
      ...(docsList !== undefined ? { pastasDocumentos: docsList } : {}),
    });
    console.log(
      `Fontes vinculadas em ${manifesto.projeto.slug}: federacao=${manifesto.fontesExternas?.pastaFederacao ?? '-'} | evidencias=${manifesto.fontesExternas?.pastaEvidencias ?? '-'} | docs=${manifesto.fontesExternas?.pastasDocumentos?.join(',') ?? '-'}`,
    );
    return;
  }

  if (cmd === 'projetos') {
    if (values.ativar) {
      const ativado = definirProjetoAtivo(String(values.ativar));
      console.log(`Projeto ativo: ${ativado.nome} (${ativado.slug})`);
      return;
    }
    const { projetoAtivo, projetos } = listarProjetosAnexados();
    if (projetos.length === 0) {
      console.log('Nenhum projeto anexado.');
      return;
    }
    for (const p of projetos) {
      const marca = p.slug === projetoAtivo ? '*' : '-';
      console.log(`${marca} ${p.slug} | ${p.nome} | repos=${p.repositorios.join(',')} | board=${p.adaptador} | autonomia=${p.autonomia}`);
    }
    return;
  }

  if (cmd === 'painel') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    console.log(gerarResumoPainel(slug));
    return;
  }

  if (cmd === 'ordem') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    if (sub === 'despachar') {
      if (!values.titulo) throw new Error('Informe --titulo');
      const repos = values.repos
        ? String(values.repos).split(',').map(s => s.trim()).filter(Boolean)
        : [];
      const ord = despacharOrdem(slug, {
        titulo: String(values.titulo),
        timeId: values.time ? String(values.time) : 'time-a',
        complexidade: (values.complexidade as Complexidade | undefined) ?? 'media',
        repositorios: repos,
        escopo: values.escopo ? String(values.escopo) : undefined,
        forcar: Boolean(values.forcar),
      });
      console.log(`Ordem criada: ${ord.id} (${ord.status}) -> ${ord.arquivo}`);
      return;
    }
    if (sub === 'atualizar') {
      if (!values.id) throw new Error('Informe --id');
      const ord = atualizarOrdem(slug, String(values.id), {
        status: values.status as EstadoOrdem | undefined,
        etapa: values.etapa ? Number.parseInt(String(values.etapa), 10) : undefined,
        pr: values.pr ? String(values.pr) : undefined,
        testes: values.testes ? String(values.testes) : undefined,
        nota: values.nota ? String(values.nota) : undefined,
        autor: values.autor ? String(values.autor) : undefined,
      });
      console.log(`Ordem atualizada: ${ord.id} -> ${ord.status}`);
      return;
    }
    if (sub === 'listar' || !sub) {
      const estado = carregarEstadoProjeto(slug);
      if (estado.ordens.length === 0) {
        console.log('Nenhuma ordem registrada.');
        return;
      }
      for (const o of estado.ordens) {
        console.log(`- ${o.id} | ${o.status} | time=${o.timeId} | repos=${o.repositorios.join(',') || '-'} | ${o.titulo}`);
      }
      return;
    }
  }

  if (cmd === 'apr') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    if (sub === 'pedir') {
      if (!values.de || !values.titulo) throw new Error('Informe --de e --titulo');
      const apr = pedirAprovacao(slug, {
        de: String(values.de),
        titulo: String(values.titulo),
        tipo: (values.tipo as TipoAprovacao | undefined) ?? 'OUTRO',
        ordemId: values.ordem ? String(values.ordem) : null,
        detalhes: values.detalhes ? String(values.detalhes) : '',
        recomendacao: values.recomendacao ? String(values.recomendacao) : '',
      });
      console.log(`Aprovação criada: ${apr.id} (${apr.tipo})`);
      return;
    }
    if (sub === 'responder') {
      if (!values.id || !values.decisao) throw new Error('Informe --id e --decisao');
      const apr = responderAprovacao(
        slug,
        String(values.id),
        String(values.decisao) as Exclude<StatusAprovacao, 'pendente'>,
        values.nota ? String(values.nota) : '',
      );
      console.log(`Aprovação ${apr.id} atualizada para ${apr.status}`);
      return;
    }
    if (sub === 'listar' || !sub) {
      const estado = carregarEstadoProjeto(slug);
      const lista = values.todas ? estado.aprovacoes : estado.aprovacoes.filter(a => a.status === 'pendente');
      if (lista.length === 0) {
        console.log('Nenhuma aprovação encontrada.');
        return;
      }
      for (const a of lista) {
        console.log(`- ${a.id} | ${a.status} | ${a.tipo} | de=${a.timeId} | ${a.titulo}`);
      }
      return;
    }
  }

  if (cmd === 'mural') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    if (sub === 'enviar') {
      if (!values.de || !values.assunto) throw new Error('Informe --de e --assunto');
      const msg = enviarMensagemMural(slug, {
        de: String(values.de),
        para: values.para ? String(values.para) : 'todos',
        tipo: (values.tipo as TipoMensagemMural | undefined) ?? 'COORDENACAO',
        assunto: String(values.assunto),
        corpo: values.corpo ? String(values.corpo) : undefined,
      });
      console.log(`Mensagem gravada: ${msg.id}`);
      return;
    }
    if (sub === 'ler' || !sub) {
      const estado = carregarEstadoProjeto(slug);
      if (estado.mural.length === 0) {
        console.log('Mural vazio.');
        return;
      }
      for (const m of estado.mural) {
        console.log(`- ${m.id} [${m.tipo}] ${m.de} -> ${m.para}: ${m.assunto}`);
      }
      return;
    }
  }

  if (cmd === 'regra') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    if (sub === 'publicar') {
      if (!values.resumo) throw new Error('Informe --resumo');
      const res = publicarRegra(slug, String(values.resumo), values.autor ? String(values.autor) : 'orquestrador');
      console.log(`Regra publicada: ${res.versao}`);
      return;
    }
    if (sub === 'sync') {
      const ver = confirmarSyncRegra(slug, values.no ? String(values.no) : 'todos');
      console.log(`Sync confirmado na versão ${ver}`);
      return;
    }
  }

  if (cmd === 'regras' && (sub === 'verificar' || !sub)) {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    const rel = verificarRegras(slug);
    console.log(
      `Regras ${rel.ok ? 'OK' : 'DRIFT'} | projeto=${rel.projeto} | versao=${rel.ultimaVersaoRegras} | hashRegrasVigente=${rel.hashRegrasVigente} | duplicados=${rel.duplicados.length} | nosDesincronizados=${rel.nosDesincronizados.length}`,
    );
    if (rel.duplicados.length > 0) {
      console.log(`Duplicados: ${rel.duplicados.join(', ')}`);
    }
    for (const no of rel.nosDesincronizados) {
      console.log(`- DESYNC ${no.id} (${no.nome}): ${no.syncRegras} != ${no.versaoVigente}`);
    }
    for (const alerta of rel.alertas) {
      console.log(`- ALERTA: ${alerta}`);
    }
    return;
  }

  if (cmd === 'contexto' && (sub === 'auditar' || !sub)) {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    const rel = auditarContexto(slug);
    console.log(
      `Contexto [${rel.projeto}] | alertas=${rel.totalAlertas} | limiares=nucleo:${rel.limiares.nucleo},orquestrador:${rel.limiares.orquestrador},time:${rel.limiares.time}`,
    );
    for (const no of rel.nos) {
      console.log(
        `- ${no.id} (${no.tipo}/${no.estado}) | tokens=${no.tokensConsiderados}/${no.limiar} | recomendacao=${no.recomendacao} | ${no.motivo}`,
      );
    }
    return;
  }

  if (cmd === 'consultar-par') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    if (!values.de || !values.para || !values['tipo-destino'] || !values.assunto || !values.mensagem) {
      throw new Error('Informe --de, --para, --tipo-destino, --assunto e --mensagem');
    }
    const res = consultarPar({
      slug,
      de: String(values.de),
      para: String(values.para),
      tipoDestino: String(values['tipo-destino']) as TipoDestinoConsultaPar,
      assunto: String(values.assunto),
      mensagem: String(values.mensagem),
      threadId: values.thread ? String(values.thread) : undefined,
    });
    console.log(
      `Consulta P2P enviada: thread=${res.threadId} | turno=${res.turnoAtual}/${res.maxTurnos} | destino=${res.tipoDestino} | envelope=${res.envelopeId} | mural=${res.mensagemMuralId}`,
    );
    return;
  }

  if (cmd === 'core' && sub === 'propagar') {
    if (!values.assunto) throw new Error('Informe --assunto');
    const { projetos } = listarProjetosAnexados();
    const coreSlug =
      (values.projeto ? String(values.projeto) : undefined) ||
      projetos.find(p => p.ehCore)?.slug ||
      '';
    if (!coreSlug) {
      throw new Error('Nenhum projeto Core encontrado. Anexe com --core ou informe --projeto.');
    }
    const destinos = values.para
      ? String(values.para)
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
      : undefined;
    const res = propagarDoCoreParaProjetos(coreSlug, {
      destinos,
      assunto: String(values.assunto),
      corpo: values.corpo ? String(values.corpo) : undefined,
      publicarRegra: Boolean(values['publicar-regra']),
    });
    console.log(
      `Propagação via Core ${res.projetoCore}: ${res.totalDestinos} satélite(s) | regra=${res.publicarRegra ? 'sim' : 'nao'} | auditoria=${res.auditoriaCoreId}`,
    );
    return;
  }

  if (cmd === 'time') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    if (sub === 'registrar') {
      if (!values.id || !values.nome) throw new Error('Informe --id e --nome');
      const no = registrarNo(slug, {
        id: String(values.id),
        nome: String(values.nome),
        modelo: values.modelo ? String(values.modelo) : undefined,
      });
      console.log(`Nó registrado: ${no.id} (${no.modelo})`);
      return;
    }
    if (sub === 'modelo') {
      if (!values.no || !values.modelo) throw new Error('Informe --no e --modelo');
      const no = calibrarModeloNo(slug, String(values.no), String(values.modelo));
      console.log(`Modelo calibrado: ${no.id} -> ${no.modelo}`);
      return;
    }
  }

  if (cmd === 'watchdog') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    const diags = executarWatchdog(slug);
    if (diags.length === 0) {
      console.log('OK — Nenhum gargalo, sessao travada ou pendencia detectada.');
      return;
    }
    for (const d of diags) {
      console.log(`- [${d.codigo}] ${d.alvo}: ${d.detalhe} -> ${d.acaoRecomendada}`);
    }
    return;
  }

  if (cmd === 'metricas') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    const m = calcularTelemetriaOrdens(slug);
    console.log(
      `Ordens: ${m.totalOrdens} total | ${m.concluidas} concluidas | ${m.ativas} ativas | duracaoMediaMin=${m.duracaoMediaMinutos ?? '-'} | rodadasMediaReview=${m.rodadasMediaReview ?? '-'}`,
    );
    return;
  }

  if (cmd === 'gc') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    const itens = avaliarGcWorktrees(slug, Boolean(values.executar));
    if (itens.length === 0) {
      console.log('Nenhum worktree auxiliar encontrado.');
      return;
    }
    for (const it of itens) {
      console.log(
        `- [${it.classificacao}] ${it.worktree} (${it.repositorio}) frente=${it.commitsAFrente} sujo=${it.sujo}${it.removido ? ' [REMOVIDO]' : ''}`,
      );
    }
    return;
  }

  if (cmd === 'obsidian-sync') {
    const alvos = values.todos
      ? listarProjetosAnexados().projetos.map(p => p.slug)
      : [resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined)];
    for (const slug of alvos) {
      const res = sincronizarNotaVivaObsidian(slug, 'cli');
      if (res.sincronizado) {
        console.log(`[OK] ${slug} -> ${res.caminho}`);
      } else {
        console.log(`[IGNORADO] ${slug} -> ${res.motivo}`);
      }
    }
    return;
  }

  if (cmd === 'memoria') {
    const slug = resolverProjetoAlvo(values.projeto ? String(values.projeto) : undefined);
    const subM = sub || 'reindexar';
    if (subM === 'reindexar') {
      const r = sincronizarIndiceMemoriaProjeto(slug);
      console.log(
        `[OK] ${r.projeto} -> ${r.totalDocumentos} docs (${r.reindexados} reindexados, ${r.removidos} removidos) em ${r.caminhoDb}`,
      );
      return;
    }
    if (subM === 'buscar') {
      const q = String(values.q || '').trim();
      if (!q) throw new Error('Informe --q "..." para buscar');
      const limite = values.limite ? Number.parseInt(String(values.limite), 10) : 8;
      const itens = buscarMemoriaProjeto(slug, q, { limite });
      for (const it of itens) {
        console.log(`- [${it.score}] ${it.titulo} (${it.caminhoRelativo}) -> ${it.trecho}`);
      }
      return;
    }
    if (subM === 'context-pack') {
      const pack = montarContextPack(slug, {
        ordemId: values.ordem ? String(values.ordem) : undefined,
        consulta: values.q ? String(values.q) : undefined,
        limiteTokens: values.tokens ? Number.parseInt(String(values.tokens), 10) : undefined,
      });
      console.log(pack.resumoTexto);
      return;
    }
    if (subM === 'sugestoes') {
      const sugs = sugerirConexoesMemoria(slug, values.limite ? Number.parseInt(String(values.limite), 10) : 8);
      for (const s of sugs) {
        console.log(`- ${s.origemTitulo} <-> ${s.destinoTitulo} (${s.termosComuns.join(', ')})`);
      }
      return;
    }
  }

  if (cmd === 'auth') {
    const cfg = values.rotacionar ? rotacionarTokenDispositivo() : obterOuCriarTokenDispositivo();
    console.log(`Token de dispositivo Vitral (${values.rotacionar ? 'rotacionado' : 'vigente'}): ${cfg.tokenDispositivo}`);
    console.log('Para expor via Tailscale Serve HTTPS no Mac mini:');
    console.log('  tailscale serve --bg http://127.0.0.1:5200');
    return;
  }

  if (cmd === 'serve') {
    const cfg = lerConfiguracaoGlobal();
    const porta = values.porta ? Number.parseInt(String(values.porta), 10) : cfg.portaSidecar;
    const pastaAtual = dirname(fileURLToPath(import.meta.url));
    const servidorEntry = resolve(pastaAtual, '../../../sidecar/dist/src/index.js');
    if (!existsSync(servidorEntry)) {
      throw new Error(`Sidecar não compilado em ${servidorEntry}. Execute npm run build.`);
    }
    const argsServe = [servidorEntry, '--porta', String(porta)];
    if (values.abrir) argsServe.push('--abrir');
    const proc = spawn(process.execPath, argsServe, { stdio: 'inherit' });
    proc.on('exit', code => process.exit(code ?? 0));
    return;
  }

  throw new Error(`Comando desconhecido: ${argv.join(' ')}`);
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
