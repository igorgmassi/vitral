import type { ConfigCustomizacao, EspacamentoHub, ModoSwarmTorre } from './customizacao';
import type { NoEquipe, SwarmEnxame, SwarmWorker } from './types';

export const CARD_W = 316;
export const HUB_W = 356;
export const CLUSTER_PAD_X = 24;
export const SATELITE_W = 148;
export const SATELITE_H = 34;
export const ARVORE_W = 206;
export const ARVORE_H = 50;

export interface EntradaGeometriaTorre {
  orq: NoEquipe | undefined;
  times: NoEquipe[];
  nucleos: NoEquipe[];
  temporarios?: NoEquipe[];
  laterais: NoEquipe[];
  swarmsPorNoId: Map<string, SwarmEnxame>;
  layoutHub: ConfigCustomizacao['layoutHub'];
  modoSwarmTorre: ModoSwarmTorre;
  modoCardHub: ConfigCustomizacao['modoCardHub'];
  espacamentoHub: EspacamentoHub;
  compacto?: boolean;
}

export interface CaixaOcupada {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface ResultadoGeometriaTorre {
  mundoW: number;
  mundoH: number;
  hubPos: { x: number; y: number };
  posicoes: Map<string, { x: number; y: number }>;
  workersPosPorNoId: Map<string, Map<string, { x: number; y: number }>>;
  hubTextoX: { esq: number; hub: number; dir: number };
  tempTextoPos?: { x: number; y: number } | null;
  alturasEstimadas: Map<string, number>;
}

function gapPorEspacamento(espacamento: EspacamentoHub): number {
  if (espacamento === 'compacto') return 26;
  if (espacamento === 'amplo') return 72;
  return 46;
}

function estimarAlturaBaseCard(modoCard: ConfigCustomizacao['modoCardHub'], ehHub: boolean): number {
  if (modoCard === 'compacto') return ehHub ? 116 : 104;
  if (modoCard === 'detalhado') return ehHub ? 196 : 182;
  return ehHub ? 174 : 160;
}

function estimarTamanhoBloco(
  no: NoEquipe,
  sw: SwarmEnxame | undefined,
  modoSwarm: ModoSwarmTorre,
  modoCard: ConfigCustomizacao['modoCardHub'],
): { cardW: number; cardH: number; totalW: number; totalH: number; vivos: SwarmWorker[] } {
  const ehHub = no.tipo === 'orquestrador';
  const cardW = ehHub ? HUB_W : CARD_W;
  const qtdSubs = no.subagentes?.length ?? 0;
  const subExtraH = qtdSubs > 0 ? 34 + Math.ceil(Math.min(qtdSubs, 6) / 2) * 30 : 0;
  const baseH = estimarAlturaBaseCard(modoCard, ehHub) + subExtraH;
  const vivos = sw ? sw.workers.filter(w => w.estado !== 'killed') : [];

  if (!sw || vivos.length === 0 || modoSwarm === 'oculto' || modoSwarm === 'faixa-viva') {
    return { cardW, cardH: baseH, totalW: cardW, totalH: baseH, vivos };
  }

  if (modoSwarm === 'colmeia') {
    const linhas = Math.ceil(vivos.length / 2);
    const totalH = baseH + 46 + linhas * 32;
    return { cardW, cardH: totalH, totalW: cardW, totalH, vivos };
  }

  if (modoSwarm === 'cluster') {
    const linhas = Math.ceil(vivos.length / 2);
    const totalW = cardW + CLUSTER_PAD_X * 2;
    const totalH = baseH + 114 + linhas * 32;
    return { cardW: totalW, cardH: totalH, totalW, totalH, vivos };
  }

  if (modoSwarm === 'arvore') {
    if (ehHub) {
      const cols = Math.min(3, vivos.length);
      const linhas = Math.ceil(vivos.length / cols);
      const wGrid = cols * (ARVORE_W + 14) - 14;
      const hGrid = linhas * (ARVORE_H + 10) + 46;
      return {
        cardW,
        cardH: baseH,
        totalW: Math.max(cardW, wGrid),
        totalH: baseH + hGrid,
        vivos,
      };
    }
    const hArvore = vivos.length * (ARVORE_H + 10) - 10;
    return {
      cardW,
      cardH: baseH,
      totalW: cardW + 64 + ARVORE_W,
      totalH: Math.max(baseH, hArvore),
      vivos,
    };
  }

  if (ehHub) {
    const cols = Math.min(4, vivos.length);
    const linhas = Math.ceil(vivos.length / cols);
    const wGrid = cols * (SATELITE_W + 14) - 14;
    const hGrid = linhas * (SATELITE_H + 10) + 44;
    return {
      cardW,
      cardH: baseH,
      totalW: Math.max(cardW, wGrid),
      totalH: baseH + hGrid,
      vivos,
    };
  }

  const hSat = vivos.length * (SATELITE_H + 10) - 10;
  return {
    cardW,
    cardH: baseH,
    totalW: cardW + 96 + SATELITE_W,
    totalH: Math.max(baseH, hSat),
    vivos,
  };
}

function posicionarWorkersDoNo(
  no: NoEquipe,
  pos: { x: number; y: number },
  vivos: SwarmWorker[],
  cardH: number,
  lado: 'esq' | 'dir' | 'hub' | 'radial',
  hubPos: { x: number; y: number },
  modoSwarm: ModoSwarmTorre,
): Map<string, { x: number; y: number }> {
  const mapa = new Map<string, { x: number; y: number }>();
  if (vivos.length === 0 || (modoSwarm !== 'satelites' && modoSwarm !== 'arvore')) {
    return mapa;
  }

  const ehSat = modoSwarm === 'satelites';
  const wItem = ehSat ? SATELITE_W : ARVORE_W;
  const hItem = ehSat ? SATELITE_H : ARVORE_H;
  const passoY = hItem + 10;

  if (lado === 'hub') {
    const maxCols = ehSat ? 4 : 3;
    const cols = Math.min(maxCols, vivos.length);
    const passoX = wItem + 14;
    const yBase = pos.y + cardH / 2 + 44 + hItem / 2;
    vivos.forEach((w, idx) => {
      const lin = Math.floor(idx / cols);
      const col = idx % cols;
      const itensNaLinha = Math.min(cols, vivos.length - lin * cols);
      const xInicio = pos.x - ((itensNaLinha - 1) * passoX) / 2;
      mapa.set(w.id, {
        x: xInicio + col * passoX,
        y: yBase + lin * passoY,
      });
    });
    return mapa;
  }

  let sinalX = lado === 'dir' ? 1 : -1;
  if (lado === 'radial') {
    sinalX = pos.x >= hubPos.x ? 1 : -1;
  }

  const distBaseX = CARD_W / 2 + (ehSat ? 60 : 54) + wItem / 2;
  const totalAltura = (vivos.length - 1) * passoY;
  vivos.forEach((w, idx) => {
    const t = vivos.length <= 1 ? 0.5 : idx / (vivos.length - 1);
    const curva = ehSat ? Math.sin(t * Math.PI) * 32 : 0;
    mapa.set(w.id, {
      x: pos.x + sinalX * (distBaseX + curva),
      y: pos.y - totalAltura / 2 + idx * passoY,
    });
  });

  return mapa;
}

export function calcularGeometriaTorre(entrada: EntradaGeometriaTorre): ResultadoGeometriaTorre {
  const {
    orq,
    times,
    nucleos,
    temporarios = [],
    laterais,
    swarmsPorNoId,
    layoutHub,
    modoSwarmTorre,
    modoCardHub,
    espacamentoHub,
    compacto = false,
  } = entrada;

  const gap = gapPorEspacamento(espacamentoHub);
  const infos = new Map<string, ReturnType<typeof estimarTamanhoBloco>>();
  const alturasEstimadas = new Map<string, number>();

  for (const no of [...(orq ? [orq] : []), ...laterais]) {
    const info = estimarTamanhoBloco(no, swarmsPorNoId.get(no.id), modoSwarmTorre, modoCardHub);
    infos.set(no.id, info);
    alturasEstimadas.set(no.id, info.totalH);
  }

  const infoOrq = orq ? infos.get(orq.id)! : { cardW: HUB_W, cardH: 170, totalW: HUB_W, totalH: 170, vivos: [] };
  const posicoes = new Map<string, { x: number; y: number }>();
  const ladoPorNo = new Map<string, 'esq' | 'dir' | 'hub' | 'radial'>();

  let hubX = 760;
  let hubY = 480;
  let xTimes = 260;
  let xNucleos = 1260;
  let tempTextoPos: { x: number; y: number } | null = null;

  const posicionarFaixaTemporarias = (yInicio: number, centroX: number): { x: number; y: number } | null => {
    if (temporarios.length === 0) return null;
    const cols = Math.min(3, temporarios.length);
    const colW = CARD_W + gap + (modoSwarmTorre === 'satelites' || modoSwarmTorre === 'arvore' ? 90 : 0);
    const posRotulo = { x: centroX, y: yInicio - 26 };
    let yCursor = yInicio;
    for (let i = 0; i < temporarios.length; i += cols) {
      const linha = temporarios.slice(i, i + cols);
      const rowH = Math.max(...linha.map(n => infos.get(n.id)?.totalH ?? 160));
      const xStart = centroX - ((linha.length - 1) * colW) / 2;
      linha.forEach((n, idx) => {
        const cx = xStart + idx * colW;
        posicoes.set(n.id, { x: cx, y: yCursor + rowH / 2 });
        ladoPorNo.set(n.id, cx >= centroX ? 'dir' : 'esq');
      });
      yCursor += rowH + gap;
    }
    return posRotulo;
  };

  if (layoutHub === 'hub-lateral' || layoutHub === 'arco-organico') {
    const ehArco = layoutHub === 'arco-organico';
    const altColTimes =
      times.reduce((acc, t) => acc + (infos.get(t.id)?.totalH ?? 160), 0) +
      Math.max(0, times.length - 1) * gap;
    const altColNucleos =
      nucleos.reduce((acc, n) => acc + (infos.get(n.id)?.totalH ?? 160), 0) +
      Math.max(0, nucleos.length - 1) * gap;
    const maxColH = Math.max(altColTimes, altColNucleos, infoOrq.totalH);

    const maxExtEsq = Math.max(CARD_W / 2, ...times.map(t => (infos.get(t.id)?.totalW ?? CARD_W) - CARD_W / 2));
    const maxExtDirHub = Math.max(infoOrq.totalW / 2, infoOrq.cardW / 2);
    const maxExtEsqNucleo = Math.max(CARD_W / 2, ...nucleos.map(n => CARD_W / 2));

    xTimes = 110 + maxExtEsq + (ehArco ? 52 : 0);
    hubX = xTimes + CARD_W / 2 + (ehArco ? 190 : 170) + maxExtDirHub;
    xNucleos = hubX + maxExtDirHub + (ehArco ? 190 : 170) + maxExtEsqNucleo;
    hubY = 120 + maxColH / 2;

    let maxBottomFixo = orq ? hubY + infoOrq.totalH - infoOrq.cardH / 2 : hubY + 80;

    let yT = hubY - altColTimes / 2;
    times.forEach((t, idx) => {
      const h = infos.get(t.id)?.totalH ?? 160;
      const tNorm = times.length <= 1 ? 0.5 : idx / (times.length - 1);
      const curva = ehArco ? Math.sin(tNorm * Math.PI) * 76 : 0;
      posicoes.set(t.id, { x: xTimes - curva, y: yT + h / 2 });
      ladoPorNo.set(t.id, 'esq');
      yT += h + gap;
    });
    if (times.length > 0) maxBottomFixo = Math.max(maxBottomFixo, yT - gap);

    let yN = hubY - altColNucleos / 2;
    nucleos.forEach((n, idx) => {
      const h = infos.get(n.id)?.totalH ?? 160;
      const tNorm = nucleos.length <= 1 ? 0.5 : idx / (nucleos.length - 1);
      const curva = ehArco ? Math.sin(tNorm * Math.PI) * 76 : 0;
      posicoes.set(n.id, { x: xNucleos + curva, y: yN + h / 2 });
      ladoPorNo.set(n.id, 'dir');
      yN += h + gap;
    });
    if (nucleos.length > 0) maxBottomFixo = Math.max(maxBottomFixo, yN - gap);

    tempTextoPos = posicionarFaixaTemporarias(maxBottomFixo + gap + 58, hubX);
  } else if (layoutHub === 'grade') {
    const maxExtEsq = Math.max(CARD_W / 2, ...times.map(t => (infos.get(t.id)?.totalW ?? CARD_W) - CARD_W / 2));
    xTimes = 110 + maxExtEsq;
    const xNucCol1 = xTimes + CARD_W / 2 + 120 + CARD_W / 2;
    const xNucCol2 = xNucCol1 + CARD_W + gap + 30;
    hubX = (xTimes + (nucleos.length > 1 ? xNucCol2 : xNucCol1)) / 2;
    hubY = 110 + infoOrq.cardH / 2;

    const yInicioGrade = hubY + infoOrq.totalH - infoOrq.cardH / 2 + gap + 48;

    let yT = yInicioGrade;
    for (const t of times) {
      const h = infos.get(t.id)?.totalH ?? 160;
      posicoes.set(t.id, { x: xTimes, y: yT + h / 2 });
      ladoPorNo.set(t.id, 'esq');
      yT += h + gap;
    }

    let yN = yInicioGrade;
    for (let i = 0; i < nucleos.length; i += 2) {
      const n1 = nucleos[i];
      const n2 = nucleos[i + 1];
      const h1 = infos.get(n1.id)?.totalH ?? 160;
      const h2 = n2 ? (infos.get(n2.id)?.totalH ?? 160) : 0;
      const rowH = Math.max(h1, h2);
      posicoes.set(n1.id, { x: xNucCol1, y: yN + rowH / 2 });
      ladoPorNo.set(n1.id, 'dir');
      if (n2) {
        posicoes.set(n2.id, { x: xNucCol2, y: yN + rowH / 2 });
        ladoPorNo.set(n2.id, 'dir');
      }
      yN += rowH + gap;
    }

    const baseTempY = Math.max(yT, yN, yInicioGrade);
    tempTextoPos = posicionarFaixaTemporarias(baseTempY + 46, hubX);
  } else {
    const somaArcos = laterais.reduce((acc, n) => {
      const inf = infos.get(n.id)!;
      return acc + Math.max(inf.totalW, inf.totalH) * (compacto ? 0.68 : 0.78) + gap;
    }, 0);
    const raioMin = Math.max(compacto ? 340 : 500, somaArcos / (Math.PI * 2));
    const rxMinHub = compacto
      ? infoOrq.cardW / 2 + CARD_W / 2 + 54
      : infoOrq.totalW / 2 + CARD_W / 2 + 120 + gap;
    const ryMinHub = compacto ? infoOrq.cardH / 2 + 120 : infoOrq.totalH + 140 + gap;
    const rx = compacto
      ? Math.max(380, raioMin * 0.88, rxMinHub)
      : Math.max(620, raioMin * 1.24, rxMinHub);
    const ry = compacto
      ? Math.max(290, raioMin * 0.72, ryMinHub)
      : Math.max(440, raioMin * 0.94, ryMinHub);
    hubX = rx + 420;
    hubY = ry + 320;
    const hubBoxY = hubY + (infoOrq.totalH - infoOrq.cardH) / 2;

    laterais.forEach((no, idx) => {
      const ang = (idx / Math.max(1, laterais.length)) * Math.PI * 2 - Math.PI / 2;
      posicoes.set(no.id, {
        x: hubX + Math.cos(ang) * rx,
        y: hubY + Math.sin(ang) * ry,
      });
      ladoPorNo.set(no.id, 'radial');
    });

    const offsetEfetivoX = (posX: number, inf: { cardW: number; totalW: number }) => {
      const extraW = inf.totalW - inf.cardW;
      if (extraW <= 0) return 0;
      const sinal = posX >= hubX ? 1 : -1;
      return (sinal * extraW) / 2;
    };

    for (let iter = 0; iter < 50; iter += 1) {
      let moveu = false;
      for (let i = 0; i < laterais.length; i += 1) {
        const a = laterais[i];
        const pa = posicoes.get(a.id)!;
        const ia = infos.get(a.id)!;
        const effAx = pa.x + offsetEfetivoX(pa.x, ia);

        const reqHubX = (ia.totalW + infoOrq.totalW) / 2 + gap * 0.85;
        const reqHubY = (ia.totalH + infoOrq.totalH) / 2 + gap * 0.85;
        const dxH = effAx - hubX;
        const dyH = pa.y - hubBoxY;
        const ovHX = reqHubX - Math.abs(dxH);
        const ovHY = reqHubY - Math.abs(dyH);
        if (ovHX > 0 && ovHY > 0) {
          moveu = true;
          if (ovHY <= ovHX) {
            pa.y += (dyH >= 0 ? 1 : -1) * ovHY;
          } else {
            pa.x += (dxH >= 0 ? 1 : -1) * ovHX;
          }
        }

        for (let j = i + 1; j < laterais.length; j += 1) {
          const b = laterais[j];
          const pb = posicoes.get(b.id)!;
          const ib = infos.get(b.id)!;
          const cxA = pa.x + offsetEfetivoX(pa.x, ia);
          const cxB = pb.x + offsetEfetivoX(pb.x, ib);
          const reqX = (ia.totalW + ib.totalW) / 2 + gap * 0.85;
          const reqY = (ia.totalH + ib.totalH) / 2 + gap * 0.85;
          const dx = cxB - cxA;
          const dy = pb.y - pa.y;
          const ovX = reqX - Math.abs(dx);
          const ovY = reqY - Math.abs(dy);
          if (ovX > 0 && ovY > 0) {
            moveu = true;
            if (ovY < ovX) {
              const s = dy >= 0 ? 1 : -1;
              pa.y -= (s * ovY) / 2;
              pb.y += (s * ovY) / 2;
            } else {
              const s = dx >= 0 ? 1 : -1;
              pa.x -= (s * ovX) / 2;
              pb.x += (s * ovX) / 2;
            }
          }
        }
      }
      if (!moveu) break;
    }
  }

  const hubPos = { x: hubX, y: hubY };
  if (orq) {
    posicoes.set(orq.id, hubPos);
    ladoPorNo.set(orq.id, 'hub');
  }

  const workersPosPorNoId = new Map<string, Map<string, { x: number; y: number }>>();
  for (const no of [...(orq ? [orq] : []), ...laterais]) {
    const pos = posicoes.get(no.id);
    const inf = infos.get(no.id);
    if (!pos || !inf) continue;
    const wMap = posicionarWorkersDoNo(
      no,
      pos,
      inf.vivos,
      inf.cardH,
      ladoPorNo.get(no.id) ?? 'esq',
      hubPos,
      modoSwarmTorre,
    );
    workersPosPorNoId.set(no.id, wMap);
  }

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const incluirCaixa = (cx: number, cy: number, w: number, h: number) => {
    minX = Math.min(minX, cx - w / 2);
    maxX = Math.max(maxX, cx + w / 2);
    minY = Math.min(minY, cy - h / 2);
    maxY = Math.max(maxY, cy + h / 2);
  };

  for (const no of [...(orq ? [orq] : []), ...laterais]) {
    const pos = posicoes.get(no.id);
    const inf = infos.get(no.id);
    if (!pos || !inf) continue;
    incluirCaixa(pos.x, pos.y, inf.cardW, inf.cardH);
    const wMap = workersPosPorNoId.get(no.id);
    if (wMap) {
      const wItem = modoSwarmTorre === 'arvore' ? ARVORE_W : SATELITE_W;
      const hItem = modoSwarmTorre === 'arvore' ? ARVORE_H : SATELITE_H;
      for (const pw of wMap.values()) {
        incluirCaixa(pw.x, pw.y, wItem, hItem);
      }
    }
  }

  if (!Number.isFinite(minX)) {
    return {
      mundoW: 1520,
      mundoH: 960,
      hubPos: { x: 760, y: 480 },
      posicoes,
      workersPosPorNoId,
      hubTextoX: { esq: 260, hub: 760, dir: 1260 },
      tempTextoPos: null,
      alturasEstimadas,
    };
  }

  const PAD_X = 96;
  const PAD_TOP = compacto && layoutHub === 'orbital' ? 112 : 96;
  const PAD_BOTTOM = 110;
  const shiftX = PAD_X - minX;
  const shiftY = PAD_TOP - minY;

  for (const p of posicoes.values()) {
    p.x += shiftX;
    p.y += shiftY;
  }
  if (tempTextoPos) {
    tempTextoPos = { x: tempTextoPos.x + shiftX, y: tempTextoPos.y + shiftY };
  }
  for (const wMap of workersPosPorNoId.values()) {
    for (const pw of wMap.values()) {
      pw.x += shiftX;
      pw.y += shiftY;
    }
  }

  const mundoW = Math.max(1280, Math.ceil(maxX - minX + PAD_X * 2));
  const mundoH = Math.max(820, Math.ceil(maxY - minY + PAD_TOP + PAD_BOTTOM));

  return {
    mundoW,
    mundoH,
    hubPos: orq ? posicoes.get(orq.id)! : { x: hubX + shiftX, y: hubY + shiftY },
    posicoes,
    workersPosPorNoId,
    hubTextoX: {
      esq: xTimes + shiftX,
      hub: (orq ? posicoes.get(orq.id)!.x : hubX + shiftX),
      dir: xNucleos + shiftX,
    },
    tempTextoPos,
    alturasEstimadas,
  };
}
