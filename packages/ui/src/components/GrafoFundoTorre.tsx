import { useId, useMemo, useState } from 'react';
import type { EstiloGrafoTorre, OpacidadeGrafoTorre } from '../customizacao';
import type { NoEquipe, NoGrafoConhecimento } from '../types';

export interface FocoAgenteGrafo {
  x: number;
  y: number;
  cor: string;
  docsIds: Set<string>;
  nomeAgente: string;
}

interface Props {
  documentos: NoGrafoConhecimento[];
  largura: number;
  altura: number;
  centroX: number;
  centroY: number;
  estilo: EstiloGrafoTorre;
  opacidade: OpacidadeGrafoTorre;
  interativo: boolean;
  compacto?: boolean;
  docsDestacadosIds?: Set<string>;
  focoAgente?: FocoAgenteGrafo | null;
  apenasRelacionados?: boolean;
  aoAbrirDocumento?: (doc: NoGrafoConhecimento) => void;
}

const STOPWORDS_GRAFO = new Set([
  'para',
  'como',
  'com',
  'mais',
  'sobre',
  'time',
  'ativo',
  'pronto',
  'aguardando',
  'ordem',
  'ordens',
  'entrega',
  'paralela',
  'worktree',
  'sessao',
  'projeto',
  'execucao',
  'disponivel',
  'nucleo',
  'geral',
]);

function extrairTokensTermo(bruto: string): string[] {
  return normalizarChave(bruto)
    .split(/[^a-z0-9-]+/)
    .filter(t => t.length >= 4 && !STOPWORDS_GRAFO.has(t));
}

export function encontrarDocsRelacionadosAoNo(
  documentos: NoGrafoConhecimento[],
  no: NoEquipe,
  ordens: Array<{ id: string; titulo: string; repositorios: string[]; branch: string }>,
): string[] {
  if (documentos.length === 0) return [];

  const ordemAtiva = no.ordemAtual ? ordens.find(o => o.id === no.ordemAtual) : undefined;
  const fragmentos = [
    no.ordemAtual ?? '',
    no.worktree !== '-' && no.worktree !== 'sem-worktree' ? no.worktree : '',
    no.atividadeAtual ?? '',
    no.resumo ?? '',
    no.nome ?? '',
    no.papel ?? '',
    ordemAtiva?.titulo ?? '',
    ...(ordemAtiva?.repositorios ?? []),
    ordemAtiva?.branch ?? '',
  ];

  const tokens = Array.from(new Set(fragmentos.flatMap(extrairTokensTermo)));
  const pontuados: Array<{ id: string; score: number }> = [];

  for (const doc of documentos) {
    const tituloNorm = normalizarChave(doc.titulo);
    const camNorm = normalizarChave(doc.caminhoRelativo);
    const tagsNorm = (doc.tags ?? []).map(normalizarChave);
    const linksNorm = (doc.linksInternos ?? []).map(normalizarChave);

    let score = 0;
    for (const tk of tokens) {
      if (tituloNorm.includes(tk)) score += 6;
      else if (camNorm.includes(tk)) score += 4;
      else if (tagsNorm.some(t => t.includes(tk))) score += 4;
      else if (linksNorm.some(l => l.includes(tk))) score += 2;
    }

    const ehEstadoVivo = camNorm.includes('estado vivo');
    const ehHome = camNorm.endsWith('home') || camNorm === 'home';
    if ((no.tipo === 'orquestrador' || no.estado === 'RUNNING') && ehEstadoVivo) score += 5;
    if (no.tipo === 'orquestrador' && ehHome) score += 4;
    if (no.tipo === 'nucleo' && (camNorm.includes('arquitetura') || camNorm.includes('contrato') || camNorm.includes('mapa'))) {
      score += 2;
    }

    if (score > 0) {
      pontuados.push({ id: doc.id, score });
    }
  }

  pontuados.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return pontuados.slice(0, 6).map(x => x.id);
}

interface NoPosicionado {
  doc: NoGrafoConhecimento;
  x: number;
  y: number;
  grau: number;
  ehHub: boolean;
  ehEstadoVivo: boolean;
  cor: string;
  orbita: 0 | 1 | 2;
}

interface ArestaGrafo {
  id: string;
  origem: NoPosicionado;
  destino: NoPosicionado;
}

function normalizarChave(valor: string): string {
  return valor
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.md$/i, '')
    .replace(/[\\/_]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function hashTexto(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function escolherCorNo(doc: NoGrafoConhecimento): string {
  const nome = doc.caminhoRelativo.toLowerCase();
  if (nome.includes('estado-vivo')) return 'var(--v-ok)';
  if (nome.endsWith('home.md') || doc.categoria === 'mapa') return 'var(--v-gold)';
  if (doc.categoria === 'contrato') return 'var(--v-temp)';
  if (doc.categoria === 'checkpoint') return 'var(--v-ok)';
  return '#a78bfa';
}

function ehDocumentoHub(doc: NoGrafoConhecimento, grau: number): boolean {
  const rel = doc.caminhoRelativo.toLowerCase();
  return rel.endsWith('home.md') || rel.includes('estado-vivo') || grau >= 3;
}

function caminhoNebulosaOuConstelacao(x1: number, y1: number, x2: number, y2: number, curvo: boolean): string {
  if (!curvo) {
    const xm = (x1 + x2) / 2;
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${xm.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const cx = mx - dy * 0.14;
  const cy = my + dx * 0.14;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

export function GrafoFundoTorre({
  documentos,
  largura,
  altura,
  centroX,
  centroY,
  estilo,
  opacidade,
  interativo,
  compacto = false,
  docsDestacadosIds,
  focoAgente = null,
  apenasRelacionados = false,
  aoAbrirDocumento,
}: Props) {
  const uid = useId().replace(/:/g, '');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const grafo = useMemo(() => {
    if (estilo === 'oculto' || documentos.length === 0) {
      return { nos: [] as NoPosicionado[], arestas: [] as ArestaGrafo[], vizinhos: new Map<string, Set<string>>() };
    }

    const porChave = new Map<string, NoGrafoConhecimento>();
    for (const d of documentos) {
      const base = d.caminhoRelativo.split('/').pop() ?? d.titulo;
      const chaves = [
        normalizarChave(d.titulo),
        normalizarChave(base),
        normalizarChave(d.caminhoRelativo),
      ];
      for (const ch of chaves) {
        if (ch && !porChave.has(ch)) porChave.set(ch, d);
      }
    }

    const paresBrutos: Array<{ origemId: string; destinoId: string }> = [];
    const vistos = new Set<string>();
    const grauMap = new Map<string, number>();

    for (const doc of documentos) {
      for (const link of doc.linksInternos ?? []) {
        const ch = normalizarChave(link);
        const alvo = porChave.get(ch) ?? porChave.get(normalizarChave(link.split('/').pop() ?? link));
        if (!alvo || alvo.id === doc.id) continue;
        const parKey = doc.id < alvo.id ? `${doc.id}::${alvo.id}` : `${alvo.id}::${doc.id}`;
        if (vistos.has(parKey)) continue;
        vistos.add(parKey);
        paresBrutos.push({ origemId: doc.id, destinoId: alvo.id });
        grauMap.set(doc.id, (grauMap.get(doc.id) ?? 0) + 1);
        grauMap.set(alvo.id, (grauMap.get(alvo.id) ?? 0) + 1);
      }
    }

    const limiteNos = compacto ? 20 : 42;
    const ordenados = [...documentos]
      .sort((a, b) => {
        const score = (d: NoGrafoConhecimento) =>
          (grauMap.get(d.id) ?? 0) * 15 +
          (d.caminhoRelativo.toLowerCase().includes('estado-vivo') ? 50 : 0) +
          (d.caminhoRelativo.toLowerCase().endsWith('home.md') ? 45 : 0) +
          (d.linksInternos?.length ?? 0) * 4;
        return score(b) - score(a) || a.titulo.localeCompare(b.titulo);
      })
      .slice(0, limiteNos);

    const selecionadosIds = new Set(ordenados.map(d => d.id));
    const padX = compacto ? 34 : 56;
    const padY = compacto ? 34 : 54;
    const rxBase = Math.max(120, Math.min(largura / 2 - padX, largura * 0.45));
    const ryBase = Math.max(90, Math.min(altura / 2 - padY, altura * 0.44));

    const nos: NoPosicionado[] = ordenados.map((doc, idx) => {
      const grau = grauMap.get(doc.id) ?? 0;
      const ehHub = ehDocumentoHub(doc, grau);
      const ehEstadoVivo = doc.caminhoRelativo.toLowerCase().includes('estado-vivo');
      const h = hashTexto(doc.id);
      const frac = ordenados.length > 1 ? idx / ordenados.length : 0;

      const orbita: 0 | 1 | 2 = ehHub ? 0 : grau >= 1 ? 1 : 2;
      let fatorR: number;
      let angulo: number;

      if (estilo === 'orbital') {
        fatorR = orbita === 0 ? 0.44 : orbita === 1 ? 0.72 : 0.96;
        angulo = frac * Math.PI * 2 + orbita * 0.65;
      } else {
        const jitterA = ((h % 1000) / 1000 - 0.5) * 0.46;
        const jitterR = (((h >>> 10) % 1000) / 1000 - 0.5) * 0.18;
        angulo = idx * 2.3999632 + jitterA;
        const faixa = orbita === 0 ? 0.46 : orbita === 1 ? 0.73 : 0.94;
        fatorR = Math.max(0.32, Math.min(1.0, faixa + jitterR));
      }

      const rawX = centroX + Math.cos(angulo) * rxBase * fatorR;
      const rawY = centroY + Math.sin(angulo) * ryBase * fatorR;
      const x = Math.max(padX, Math.min(largura - padX, rawX));
      const y = Math.max(padY, Math.min(altura - padY, rawY));

      return {
        doc,
        x,
        y,
        grau,
        ehHub,
        ehEstadoVivo,
        cor: escolherCorNo(doc),
        orbita,
      };
    });

    const porId = new Map(nos.map(n => [n.doc.id, n]));
    const vizinhos = new Map<string, Set<string>>();
    const arestas: ArestaGrafo[] = [];

    for (const par of paresBrutos) {
      if (!selecionadosIds.has(par.origemId) || !selecionadosIds.has(par.destinoId)) continue;
      const o = porId.get(par.origemId);
      const d = porId.get(par.destinoId);
      if (!o || !d) continue;
      arestas.push({ id: `${o.doc.id}->${d.doc.id}`, origem: o, destino: d });
      if (!vizinhos.has(o.doc.id)) vizinhos.set(o.doc.id, new Set());
      if (!vizinhos.has(d.doc.id)) vizinhos.set(d.doc.id, new Set());
      vizinhos.get(o.doc.id)!.add(d.doc.id);
      vizinhos.get(d.doc.id)!.add(o.doc.id);
    }

    return { nos, arestas, vizinhos };
  }, [documentos, largura, altura, centroX, centroY, estilo, compacto]);

  if (estilo === 'oculto' || grafo.nos.length === 0) {
    return null;
  }

  const fatorOpacidade = opacidade === 'sutil' ? 0.28 : opacidade === 'destaque' ? 0.8 : 0.52;
  const vizinhosHover = hoveredId ? grafo.vizinhos.get(hoveredId) ?? new Set<string>() : null;
  const rxOrbita = Math.max(110, Math.min(largura / 2 - 44, largura * 0.44));
  const ryOrbita = Math.max(84, Math.min(altura / 2 - 44, altura * 0.43));
  const hubsDestacados = grafo.nos.filter(n => n.ehHub).slice(0, compacto ? 3 : 6);
  const hubsIds = new Set(hubsDestacados.map(h => h.doc.id));
  const temRelacionadosAtivos =
    Boolean(docsDestacadosIds && docsDestacadosIds.size > 0) || Boolean(focoAgente && focoAgente.docsIds.size > 0);
  const nosComFocoAgente = focoAgente
    ? grafo.nos.filter(n => focoAgente.docsIds.has(n.doc.id))
    : [];

  return (
    <svg
      width={largura}
      height={altura}
      viewBox={`0 0 ${largura} ${altura}`}
      aria-hidden={!interativo}
      overflow="visible"
      className="absolute inset-0 pointer-events-none select-none"
      style={{ zIndex: 0, overflow: 'visible' }}
    >
      <defs>
        <radialGradient id={`neb-gold-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--v-gold)" stopOpacity="0.26" />
          <stop offset="45%" stopColor="var(--v-gold)" stopOpacity="0.08" />
          <stop offset="78%" stopColor="var(--v-gold)" stopOpacity="0.015" />
          <stop offset="100%" stopColor="var(--v-gold)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`neb-temp-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--v-temp)" stopOpacity="0.26" />
          <stop offset="45%" stopColor="var(--v-temp)" stopOpacity="0.08" />
          <stop offset="78%" stopColor="var(--v-temp)" stopOpacity="0.015" />
          <stop offset="100%" stopColor="var(--v-temp)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`neb-ok-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--v-ok)" stopOpacity="0.26" />
          <stop offset="45%" stopColor="var(--v-ok)" stopOpacity="0.08" />
          <stop offset="78%" stopColor="var(--v-ok)" stopOpacity="0.015" />
          <stop offset="100%" stopColor="var(--v-ok)" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g opacity={hoveredId ? Math.max(0.18, fatorOpacidade * 0.65) : fatorOpacidade}>
        {estilo === 'orbital' && (
          <g>
            {[0.44, 0.72, 0.96].map((f, idx) => (
              <ellipse
                key={`orb-${idx}`}
                cx={centroX}
                cy={centroY}
                rx={rxOrbita * f}
                ry={ryOrbita * f}
                fill="none"
                stroke={idx === 0 ? 'var(--v-gold)' : 'var(--v-temp)'}
                strokeWidth={idx === 0 ? 1.15 : 0.85}
                strokeDasharray={idx === 1 ? '6 6' : '3 7'}
                strokeOpacity={idx === 0 ? 0.36 : 0.24}
              />
            ))}
            {[0, 60, 120, 180, 240, 300].map(deg => {
              const rad = (deg * Math.PI) / 180;
              return (
                <line
                  key={`rad-${deg}`}
                  x1={centroX + Math.cos(rad) * rxOrbita * 0.32}
                  y1={centroY + Math.sin(rad) * ryOrbita * 0.32}
                  x2={centroX + Math.cos(rad) * rxOrbita * 0.99}
                  y2={centroY + Math.sin(rad) * ryOrbita * 0.99}
                  stroke="var(--v-border)"
                  strokeWidth={0.7}
                  strokeOpacity={0.22}
                />
              );
            })}
          </g>
        )}

        {estilo === 'blueprint' && (
          <g stroke="var(--v-temp)" strokeOpacity={0.18} strokeWidth={0.75}>
            <line x1={28} y1={centroY} x2={largura - 28} y2={centroY} strokeDasharray="8 6" />
            <line x1={centroX} y1={28} x2={centroX} y2={altura - 28} strokeDasharray="8 6" />
            <rect
              x={24}
              y={24}
              width={Math.max(40, largura - 48)}
              height={Math.max(40, altura - 48)}
              fill="none"
              strokeDasharray="3 5"
              rx={10}
            />
          </g>
        )}

        {estilo === 'nebulosa' &&
          grafo.nos
            .filter(n => n.ehHub || n.grau >= 2)
            .slice(0, compacto ? 6 : 12)
            .map(n => {
              const gradId = n.ehEstadoVivo
                ? `neb-ok-${uid}`
                : n.doc.categoria === 'contrato'
                  ? `neb-temp-${uid}`
                  : `neb-gold-${uid}`;
              const rCloud = compacto ? 68 : 112;
              return <circle key={`cloud-${n.doc.id}`} cx={n.x} cy={n.y} r={rCloud} fill={`url(#${gradId})`} />;
            })}

        {grafo.arestas.map(a => {
          const conectadaHover =
            hoveredId !== null && (a.origem.doc.id === hoveredId || a.destino.doc.id === hoveredId);
          const conectadaFoco =
            (focoAgente &&
              (focoAgente.docsIds.has(a.origem.doc.id) || focoAgente.docsIds.has(a.destino.doc.id))) ||
            (docsDestacadosIds &&
              (docsDestacadosIds.has(a.origem.doc.id) || docsDestacadosIds.has(a.destino.doc.id)));
          const ehBlueprint = estilo === 'blueprint';
          const d = caminhoNebulosaOuConstelacao(
            a.origem.x,
            a.origem.y,
            a.destino.x,
            a.destino.y,
            !ehBlueprint,
          );
          const stroke = conectadaHover
            ? 'var(--v-gold)'
            : conectadaFoco
              ? focoAgente?.cor ?? 'var(--v-ok)'
              : estilo === 'blueprint'
                ? 'var(--v-temp)'
                : a.origem.ehEstadoVivo || a.destino.ehEstadoVivo
                  ? 'var(--v-ok)'
                  : 'var(--v-gold)';

          const opBaseAresta =
            apenasRelacionados && temRelacionadosAtivos && !conectadaHover && !conectadaFoco
              ? 0.08
              : conectadaHover
                ? 0.92
                : conectadaFoco
                  ? 0.72
                  : estilo === 'nebulosa'
                    ? 0.48
                    : 0.36;

          return (
            <g key={`e-${a.id}`}>
              {estilo === 'nebulosa' && (
                <path
                  d={d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={compacto ? 3.2 : 4.6}
                  strokeOpacity={apenasRelacionados && temRelacionadosAtivos && !conectadaFoco ? 0.04 : 0.14}
                  strokeLinecap="round"
                />
              )}
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={conectadaHover ? 1.8 : conectadaFoco ? 1.45 : ehBlueprint ? 0.95 : 1.05}
                strokeOpacity={opBaseAresta}
                strokeDasharray={ehBlueprint ? '4 3' : undefined}
              />
            </g>
          );
        })}
      </g>

      {focoAgente && nosComFocoAgente.length > 0 && (
        <g className="pointer-events-none">
          {nosComFocoAgente.map(n => {
            const d = caminhoNebulosaOuConstelacao(focoAgente.x, focoAgente.y, n.x, n.y, true);
            return (
              <g key={`wire-agente-${n.doc.id}`}>
                <path
                  d={d}
                  fill="none"
                  stroke={focoAgente.cor}
                  strokeWidth={3.6}
                  strokeOpacity={0.14}
                  strokeLinecap="round"
                />
                <path
                  d={d}
                  fill="none"
                  stroke={focoAgente.cor}
                  strokeWidth={1.35}
                  strokeOpacity={0.68}
                  strokeDasharray="5 4"
                  className="v-edge-stream-subtle"
                />
              </g>
            );
          })}
        </g>
      )}

      {grafo.nos.map(n => {
        const isHov = hoveredId === n.doc.id;
        const isViz = Boolean(vizinhosHover?.has(n.doc.id));
        const isFocoAgente = Boolean(focoAgente?.docsIds.has(n.doc.id));
        const isExecucao = Boolean(docsDestacadosIds?.has(n.doc.id));
        const opNo =
          apenasRelacionados && temRelacionadosAtivos && !isHov && !isViz && !isFocoAgente && !isExecucao
            ? 0.1
            : hoveredId
              ? isHov || isViz || isFocoAgente
                ? 0.98
                : Math.max(0.14, fatorOpacidade * 0.45)
              : isHov || isFocoAgente
                ? 0.98
                : isExecucao
                  ? 0.92
                  : Math.min(0.95, fatorOpacidade + (n.ehHub ? 0.22 : 0.08));
        const raio = n.ehHub ? (compacto ? 4.8 : 6.4) : n.grau > 0 ? (compacto ? 3.2 : 4.2) : 2.6;
        const mostrarRotulo =
          isHov ||
          isViz ||
          isFocoAgente ||
          (!compacto && (isExecucao || hubsIds.has(n.doc.id))) ||
          (compacto && (n.ehEstadoVivo || isExecucao));
        const tituloCurto = n.doc.titulo.length > 28 ? `${n.doc.titulo.slice(0, 26)}…` : n.doc.titulo;
        const corDestaque = isFocoAgente ? focoAgente!.cor : isExecucao ? 'var(--v-ok)' : n.cor;

        return (
          <g
            key={`n-${n.doc.id}`}
            opacity={opNo}
            data-vitral-node={interativo ? 'true' : undefined}
            className={interativo && aoAbrirDocumento ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'}
            onPointerDown={
              interativo && aoAbrirDocumento
                ? e => {
                    e.stopPropagation();
                  }
                : undefined
            }
            onMouseEnter={interativo ? () => setHoveredId(n.doc.id) : undefined}
            onMouseLeave={interativo ? () => setHoveredId(curr => (curr === n.doc.id ? null : curr)) : undefined}
            onClick={
              interativo && aoAbrirDocumento
                ? e => {
                    e.stopPropagation();
                    aoAbrirDocumento(n.doc);
                  }
                : undefined
            }
          >
            {interativo && <circle cx={n.x} cy={n.y} r={compacto ? 12 : 16} fill="transparent" />}

            {(n.ehHub || isExecucao || isFocoAgente) && estilo !== 'blueprint' && (
              <circle
                cx={n.x}
                cy={n.y}
                r={raio + (compacto ? 4 : 6.5)}
                fill="none"
                stroke={corDestaque}
                strokeWidth={isFocoAgente || isExecucao ? 1.45 : 1}
                strokeOpacity={isFocoAgente || isExecucao ? 0.78 : 0.42}
                className={n.ehEstadoVivo || n.ehHub || isExecucao || isFocoAgente ? 'v-grafo-hub-pulse' : undefined}
              />
            )}

            {estilo === 'blueprint' ? (
              <>
                <polygon
                  points={`${n.x},${n.y - raio - 1.5} ${n.x + raio + 1.5},${n.y} ${n.x},${n.y + raio + 1.5} ${n.x - raio - 1.5},${n.y}`}
                  fill="var(--v-bg)"
                  stroke={isHov ? 'var(--v-gold)' : n.cor}
                  strokeWidth={isHov ? 1.8 : 1.2}
                />
                {n.ehHub && (
                  <path
                    d={`M ${n.x - raio - 5} ${n.y} H ${n.x + raio + 5} M ${n.x} ${n.y - raio - 5} V ${n.y + raio + 5}`}
                    stroke="var(--v-temp)"
                    strokeWidth={0.7}
                    strokeOpacity={0.5}
                  />
                )}
              </>
            ) : (
              <circle
                cx={n.x}
                cy={n.y}
                r={isHov ? raio + 1.8 : raio}
                fill={n.cor}
                stroke={isHov ? '#ffffff' : 'var(--v-bg)'}
                strokeWidth={isHov ? 1.5 : 1}
              />
            )}

            {mostrarRotulo && (
              <g transform={`translate(${n.x}, ${n.y - raio - (compacto ? 8 : 10)})`}>
                {isHov && (
                  <rect
                    x={-(tituloCurto.length * 3.1 + 8)}
                    y={-11}
                    width={tituloCurto.length * 6.2 + 16}
                    height={16}
                    rx={4}
                    fill="var(--v-surface)"
                    fillOpacity={0.95}
                    stroke="var(--v-gold)"
                    strokeWidth={0.8}
                  />
                )}
                <text
                  textAnchor="middle"
                  y={isHov ? 0.5 : 0}
                  fill={isHov ? 'var(--v-ivory)' : n.cor}
                  fontSize={isHov ? 10 : compacto ? 8.5 : 9.5}
                  fontFamily={estilo === 'blueprint' ? 'var(--v-font-mono)' : 'var(--v-font-sans)'}
                  fontWeight={n.ehHub || isHov ? 600 : 500}
                >
                  {estilo === 'blueprint' && !isHov ? `[[${tituloCurto}]]` : tituloCurto}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
