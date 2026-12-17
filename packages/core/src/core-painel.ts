import { lerIndiceProjetos } from './attach.js';
import { carregarEstadoProjeto, listarPropagacoesCore } from './federacao.js';
import { gerarRelatorioFinOps } from './finops-replay.js';
import type { Aprovacao, EstadoProjetoCompleto, NoEquipe, TipoMensagemMural } from './types.js';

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
  tipo: TipoMensagemMural;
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

function extrairNumeroVersao(v: string): number {
  const m = /^v(\d+)$/i.exec(v.trim());
  return m ? Number.parseInt(m[1], 10) : 0;
}

export function gerarPainelCoreConsolidado(
  projetoCoreSlug?: string,
  nosVivosPorSlug?: Map<string, NoEquipe[]>,
): PainelCoreConsolidado {
  const indice = lerIndiceProjetos();
  const alvoCore =
    (projetoCoreSlug ? indice.projetos.find(p => p.slug === projetoCoreSlug.trim()) : undefined) ??
    indice.projetos.find(p => p.ehCore);

  const carregados = new Map<string, { estado: EstadoProjetoCompleto; nos: NoEquipe[] }>();
  const porProjeto: ResumoProjetoPainelCore[] = [];
  const aprsPendentes: AprGlobalCoreItem[] = [];

  let totalRunning = 0;
  let totalOrdensAtivas = 0;
  let custoTotalUsd = 0;
  let economiaCacheTotalUsd = 0;
  let pesoEntradaTotal = 0;
  let pesoCacheTotal = 0;

  for (const entrada of indice.projetos) {
    let estado: EstadoProjetoCompleto;
    try {
      estado = carregarEstadoProjeto(entrada.slug);
    } catch {
      continue;
    }
    const nos = nosVivosPorSlug?.get(entrada.slug) ?? estado.registro.nos;
    carregados.set(entrada.slug, { estado, nos });

    const ehCore = Boolean(entrada.ehCore || estado.manifesto.projeto.ehCore);
    const nosFixos = nos.filter(n => n.tipo !== 'temporario' && !n.temporario);
    const nosDesatualizados = nosFixos.filter(n => n.syncRegras !== estado.registro.ultimaVersaoRegras).length;
    const runningCount = nos.filter(n => n.estado === 'RUNNING').length;
    const ordensAtivas = estado.ordens.filter(o => o.status !== 'concluida' && o.status !== 'cancelada').length;
    const pendentes = estado.aprovacoes.filter(a => a.status === 'pendente');

    for (const apr of pendentes) {
      aprsPendentes.push({
        projetoSlug: entrada.slug,
        projetoNome: estado.manifesto.projeto.nome,
        ehCore,
        apr,
      });
    }

    const fin = gerarRelatorioFinOps(entrada.slug, nos);
    totalRunning += runningCount;
    totalOrdensAtivas += ordensAtivas;
    custoTotalUsd += fin.custoTotalEstimadoUsd;
    economiaCacheTotalUsd += fin.economiaCacheEstimadaUsd;
    pesoEntradaTotal += fin.totalTokensEntrada;
    pesoCacheTotal += fin.totalTokensCache;

    porProjeto.push({
      slug: entrada.slug,
      nome: estado.manifesto.projeto.nome,
      ehCore,
      runningCount,
      totalNos: nos.length,
      ordensAtivas,
      pendentesApr: pendentes.length,
      ultimaVersaoRegras: estado.registro.ultimaVersaoRegras,
      nosDesatualizados,
      custoEstimadoUsd: fin.custoTotalEstimadoUsd,
      economiaCacheUsd: fin.economiaCacheEstimadaUsd,
      taxaCachePct: fin.taxaCacheMediaPct,
    });
  }

  porProjeto.sort((a, b) => Number(b.ehCore) - Number(a.ehCore));
  aprsPendentes.sort((a, b) => b.apr.criadaEm.localeCompare(a.apr.criadaEm));

  const coreResumo = porProjeto.find(p => p.ehCore) ?? (alvoCore ? porProjeto.find(p => p.slug === alvoCore.slug) : undefined) ?? null;

  const propagacoes: PropagacaoCoreRastreada[] = [];
  if (coreResumo) {
    const registros = listarPropagacoesCore(coreResumo.slug).slice(0, 25);
    for (const reg of registros) {
      const entregas: EntregaPropagacaoStatus[] = [];
      let destinosSincronizados = 0;

      for (const item of reg.entregas) {
        const satDados = carregados.get(item.slug);
        if (!satDados) {
          entregas.push({
            slug: item.slug,
            nome: item.slug,
            mensagemId: item.mensagemId,
            ...(item.versaoRegra ? { versaoAlvo: item.versaoRegra } : {}),
            versaoAtual: '-',
            nosSincronizados: 0,
            totalNosFixos: 0,
            sincronizado: false,
          });
          continue;
        }
        const { estado: satEst, nos: satNos } = satDados;
        const satFixos = satNos.filter(n => n.tipo !== 'temporario' && !n.temporario);
        const versaoAtual = satEst.registro.ultimaVersaoRegras;
        const versaoReferencia = item.versaoRegra || versaoAtual;
        const numRef = extrairNumeroVersao(versaoReferencia);
        const nosSincronizados = satFixos.filter(n =>
          numRef > 0 ? extrairNumeroVersao(n.syncRegras) >= numRef : n.syncRegras === versaoReferencia,
        ).length;
        const sincronizado = satFixos.length === 0 ? true : nosSincronizados === satFixos.length;
        if (sincronizado) destinosSincronizados += 1;

        entregas.push({
          slug: item.slug,
          nome: satEst.manifesto.projeto.nome,
          mensagemId: item.mensagemId,
          ...(item.versaoRegra ? { versaoAlvo: item.versaoRegra } : {}),
          versaoAtual,
          nosSincronizados,
          totalNosFixos: satFixos.length,
          sincronizado,
        });
      }

      propagacoes.push({
        id: reg.id,
        criadaEm: reg.criadaEm,
        tipo: reg.tipo,
        publicarRegra: reg.publicarRegra,
        assunto: reg.assunto,
        totalDestinos: entregas.length,
        destinosSincronizados,
        entregas,
      });
    }
  }

  const totalBaseCache = pesoEntradaTotal + pesoCacheTotal;
  const taxaCacheMediaPct = totalBaseCache > 0 ? Math.round((pesoCacheTotal / totalBaseCache) * 100) : 0;

  return {
    projetoCore: coreResumo
      ? {
          slug: coreResumo.slug,
          nome: coreResumo.nome,
          ultimaVersaoRegras: coreResumo.ultimaVersaoRegras,
        }
      : null,
    geradoEm: new Date().toISOString(),
    totais: {
      totalProjetos: porProjeto.length,
      totalSatelites: porProjeto.filter(p => !p.ehCore).length,
      projetosEmSync: porProjeto.filter(p => p.nosDesatualizados === 0).length,
      totalRunning,
      totalOrdensAtivas,
      totalAprsPendentes: aprsPendentes.length,
      custoTotalUsd: Number(custoTotalUsd.toFixed(4)),
      economiaCacheTotalUsd: Number(economiaCacheTotalUsd.toFixed(4)),
      taxaCacheMediaPct,
    },
    porProjeto,
    aprsPendentes,
    propagacoes,
  };
}
