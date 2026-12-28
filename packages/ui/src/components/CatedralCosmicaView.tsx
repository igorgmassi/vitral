import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { FiltroSubagentesTorre } from '../customizacao';
import { filtrarSubagentesTorre } from '../subagentes-filtro';
import type { NoEquipe, ProjetoTorreVivo, SubagenteConversa, SwarmEnxame } from '../types';

interface Props {
  projetosVivos: ProjetoTorreVivo[];
  projetoInicialSlug?: string | null;
  swarms: SwarmEnxame[];
  filtroSubagentes: FiltroSubagentesTorre;
  aoSair: () => void;
}

interface SussurroAtivo {
  nome: string;
  estado: string;
  tom: 'ouro' | 'eter' | 'carmesim' | 'cinza';
}

interface CapelaLayout {
  projeto: ProjetoTorreVivo;
  x: number;
  y: number;
  anguloRad: number;
  raio: number;
  temBloqueado: boolean;
  subagentes: SubagenteConversa[];
  workersAtivos: Array<{ id: string; papel: string }>;
}

interface LancetaLayout {
  no: NoEquipe;
  anguloRad: number;
  anguloGraus: number;
  rBase: number;
  rTopo: number;
  meiaLargBase: number;
  meiaLargOmbro: number;
  papelSilhueta: 'vigia' | 'escriba' | 'sentinela' | 'arquiteto';
  subagentes: SubagenteConversa[];
  workersAtivos: Array<{ id: string; papel: string }>;
  ancoraX: number;
  ancoraY: number;
  pontaX: number;
  pontaY: number;
}

const VIEWBOX_METADE = 560;
const ESCALA_MIN = 0.45;
const ESCALA_MAX = 3.2;
const LIMIAR_MERGULHO = 1.85;
const LIMIAR_EMERGIR = 0.62;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function limparId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

function encontrarSwarmDoNo(
  no: NoEquipe,
  slugProjeto: string,
  swarms: SwarmEnxame[],
): SwarmEnxame | undefined {
  return swarms.find(
    s =>
      (no.swarmId && s.id === no.swarmId) ||
      (no.conversationId && s.id === no.conversationId) ||
      (!no.conversationId && s.projetoSlug === slugProjeto && s.timeIdVinculado === no.id),
  );
}

function escolherSilhueta(
  no: NoEquipe,
  idx: number,
): 'vigia' | 'escriba' | 'sentinela' | 'arquiteto' {
  const texto = `${no.papel} ${no.nome}`.toLowerCase();
  if (texto.includes('revis') || texto.includes('vigia') || texto.includes('audit') || texto.includes('qa')) {
    return 'vigia';
  }
  if (texto.includes('doc') || texto.includes('escrib') || texto.includes('wiki') || texto.includes('guia')) {
    return 'escriba';
  }
  if (texto.includes('ops') || texto.includes('sentin') || texto.includes('guard') || texto.includes('segur')) {
    return 'sentinela';
  }
  if (texto.includes('arq') || texto.includes('plan') || texto.includes('lead') || texto.includes('core')) {
    return 'arquiteto';
  }
  const ciclo: Array<'vigia' | 'escriba' | 'sentinela' | 'arquiteto'> = [
    'vigia',
    'escriba',
    'sentinela',
    'arquiteto',
  ];
  return ciclo[idx % ciclo.length];
}

function construirPathLanceta(
  rBase: number,
  rTopo: number,
  meiaLargBase: number,
  meiaLargOmbro: number,
): string {
  const yBase = -rBase;
  const yTopo = -rTopo;
  const yOmbro = yBase - (rTopo - rBase) * 0.68;
  const yCtrlL = yBase - (rTopo - rBase) * 0.34;
  return [
    `M ${-meiaLargBase} ${yBase}`,
    `C ${-meiaLargBase * 1.06} ${yCtrlL} ${-meiaLargOmbro} ${yOmbro + 26} ${-meiaLargOmbro} ${yOmbro}`,
    `C ${-meiaLargOmbro} ${yTopo + (rTopo - rBase) * 0.21} ${-meiaLargOmbro * 0.38} ${yTopo + (rTopo - rBase) * 0.08} 0 ${yTopo}`,
    `C ${meiaLargOmbro * 0.38} ${yTopo + (rTopo - rBase) * 0.08} ${meiaLargOmbro} ${yTopo + (rTopo - rBase) * 0.21} ${meiaLargOmbro} ${yOmbro}`,
    `C ${meiaLargOmbro} ${yOmbro + 26} ${meiaLargBase * 1.06} ${yCtrlL} ${meiaLargBase} ${yBase}`,
    `Q 0 ${yBase - 14} ${-meiaLargBase} ${yBase}`,
    'Z',
  ].join(' ');
}

function construirPathPetalasCapela(
  n: number,
  rInterno: number,
  rExterno: number,
): Array<{ d: string; anguloRad: number }> {
  const total = Math.max(1, n);
  const passo = (Math.PI * 2) / total;
  const meiaAbertura = clamp(passo * 0.36, 0.14, 0.56);
  const petala: Array<{ d: string; anguloRad: number }> = [];
  for (let i = 0; i < total; i += 1) {
    const a = -Math.PI / 2 + i * passo;
    const aE = a - meiaAbertura;
    const aD = a + meiaAbertura;
    const rMeio = rInterno + (rExterno - rInterno) * 0.62;
    const x1 = Math.cos(aE) * rInterno;
    const y1 = Math.sin(aE) * rInterno;
    const x2 = Math.cos(aE * 0.999) * rMeio;
    const y2 = Math.sin(aE * 0.999) * rMeio;
    const xt = Math.cos(a) * rExterno;
    const yt = Math.sin(a) * rExterno;
    const x3 = Math.cos(aD) * rMeio;
    const y3 = Math.sin(aD) * rMeio;
    const x4 = Math.cos(aD) * rInterno;
    const y4 = Math.sin(aD) * rInterno;
    petala.push({
      anguloRad: a,
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} Q ${(Math.cos(a - meiaAbertura * 0.45) * rExterno * 0.97).toFixed(1)} ${(Math.sin(a - meiaAbertura * 0.45) * rExterno * 0.97).toFixed(1)} ${xt.toFixed(1)} ${yt.toFixed(1)} Q ${(Math.cos(a + meiaAbertura * 0.45) * rExterno * 0.97).toFixed(1)} ${(Math.sin(a + meiaAbertura * 0.45) * rExterno * 0.97).toFixed(1)} ${x3.toFixed(1)} ${y3.toFixed(1)} L ${x4.toFixed(1)} ${y4.toFixed(1)} Z`,
    });
  }
  return petala;
}

function construirPathCuspes(raioBase: number, raioPonta: number, quantidade: number): string {
  const pts: string[] = [];
  const passo = (Math.PI * 2) / quantidade;
  for (let i = 0; i < quantidade; i += 1) {
    const a0 = i * passo;
    const aMeio = a0 + passo * 0.5;
    const a1 = a0 + passo;
    const x0 = Math.cos(a0) * raioBase;
    const y0 = Math.sin(a0) * raioBase;
    const xc = Math.cos(aMeio) * raioPonta;
    const yc = Math.sin(aMeio) * raioPonta;
    const x1 = Math.cos(a1) * raioBase;
    const y1 = Math.sin(a1) * raioBase;
    const c1x = Math.cos(a0 + passo * 0.24) * (raioBase + (raioPonta - raioBase) * 0.16);
    const c1y = Math.sin(a0 + passo * 0.24) * (raioBase + (raioPonta - raioBase) * 0.16);
    const c2x = Math.cos(aMeio - passo * 0.16) * (raioBase + (raioPonta - raioBase) * 0.72);
    const c2y = Math.sin(aMeio - passo * 0.16) * (raioBase + (raioPonta - raioBase) * 0.72);
    const c3x = Math.cos(aMeio + passo * 0.16) * (raioBase + (raioPonta - raioBase) * 0.72);
    const c3y = Math.sin(aMeio + passo * 0.16) * (raioBase + (raioPonta - raioBase) * 0.72);
    const c4x = Math.cos(a1 - passo * 0.24) * (raioBase + (raioPonta - raioBase) * 0.16);
    const c4y = Math.sin(a1 - passo * 0.24) * (raioBase + (raioPonta - raioBase) * 0.16);
    if (i === 0) pts.push(`M ${x0.toFixed(1)} ${y0.toFixed(1)}`);
    pts.push(
      `C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${xc.toFixed(1)} ${yc.toFixed(1)}`,
    );
    pts.push(
      `C ${c3x.toFixed(1)} ${c3y.toFixed(1)} ${c4x.toFixed(1)} ${c4y.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`,
    );
  }
  pts.push('Z');
  return pts.join(' ');
}

function construirFilamentoOrganico(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  semente: number,
): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const curvA = (semente % 2 === 0 ? 1 : -1) * Math.min(34, dist * 0.18);
  const curvB = -curvA * 0.7;
  const c1x = x1 + dx * 0.34 + nx * curvA;
  const c1y = y1 + dy * 0.34 + ny * curvA;
  const c2x = x1 + dx * 0.68 + nx * curvB;
  const c2y = y1 + dy * 0.68 + ny * curvB;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function construirVeiaRachadura(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  semente: number,
): string {
  const passos = 5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const segs = [`M ${x1.toFixed(1)} ${y1.toFixed(1)}`];
  for (let i = 1; i < passos; i += 1) {
    const t = i / passos;
    const desvio = Math.sin(semente * 3.17 + i * 2.41) * (dist * 0.085);
    const px = x1 + dx * t + nx * desvio;
    const py = y1 + dy * t + ny * desvio;
    segs.push(`L ${px.toFixed(1)} ${py.toFixed(1)}`);
  }
  segs.push(`L ${x2.toFixed(1)} ${y2.toFixed(1)}`);
  return segs.join(' ');
}

function SilhuetaVitral({
  papel,
  yCentro,
  anguloRotacao,
  escala,
  corAro,
}: {
  papel: 'vigia' | 'escriba' | 'sentinela' | 'arquiteto';
  yCentro: number;
  anguloRotacao: number;
  escala: number;
  corAro: string;
}) {
  const sombra = '#030206';
  return (
    <g transform={`translate(0 ${yCentro.toFixed(1)}) rotate(${anguloRotacao.toFixed(2)}) scale(${escala.toFixed(3)})`}>
      {papel === 'vigia' && (
        <g>
          <path
            d="M 0 -56 L -12 -30 L -24 -12 L -31 48 L -14 54 L 0 46 L 14 54 L 31 48 L 24 -12 L 12 -30 Z"
            fill={sombra}
            stroke={corAro}
            strokeWidth="0.9"
          />
          <path
            d="M 0 -46 C -9 -32 -11 -18 -5 -10 C -2 -6 2 -6 5 -10 C 11 -18 9 -32 0 -46 Z"
            fill="#0d0914"
            stroke={corAro}
            strokeWidth="0.55"
            strokeOpacity="0.6"
          />
          <ellipse cx="-3.6" cy="-23" rx="1.6" ry="0.9" fill={corAro} fillOpacity="0.85" />
          <ellipse cx="3.6" cy="-23" rx="1.6" ry="0.9" fill={corAro} fillOpacity="0.85" />
          <line x1="20" y1="-34" x2="24" y2="56" stroke={corAro} strokeWidth="1.2" />
          <polygon points="20,-42 25,-34 20,-26 15,-34" fill={corAro} fillOpacity="0.72" />
        </g>
      )}
      {papel === 'escriba' && (
        <g>
          <path
            d="M 0 -50 C -13 -44 -17 -26 -14 -14 L -29 2 L -25 54 L 25 54 L 29 2 L 14 -14 C 17 -26 13 -44 0 -50 Z"
            fill={sombra}
            stroke={corAro}
            strokeWidth="0.9"
          />
          <path
            d="M -21 -14 L -9 -24 L 0 -16 L 9 -24 L 21 -14 L 14 -4 L -14 -4 Z"
            fill="#0d0914"
            stroke={corAro}
            strokeWidth="0.6"
          />
          <path
            d="M -17 16 L 0 9 L 17 16 L 14 34 L 0 28 L -14 34 Z"
            fill={corAro}
            fillOpacity="0.22"
            stroke={corAro}
            strokeWidth="0.9"
          />
          <line x1="0" y1="9" x2="0" y2="28" stroke={corAro} strokeWidth="0.8" />
          <path d="M -11 19 L -3 16 M -11 24 L -3 21 M 11 19 L 3 16 M 11 24 L 3 21" stroke={corAro} strokeWidth="0.55" />
        </g>
      )}
      {papel === 'sentinela' && (
        <g>
          <path
            d="M -14 -54 L -8 -38 L 0 -46 L 8 -38 L 14 -54 L 12 -24 L 18 -14 L 34 -4 L 28 18 L 23 55 L 7 50 L 0 56 L -7 50 L -23 55 L -28 18 L -34 -4 L -18 -14 L -12 -24 Z"
            fill={sombra}
            stroke={corAro}
            strokeWidth="0.9"
          />
          <path d="M -7 -26 L 0 -22 L 7 -26 L 0 -10 Z" fill={corAro} fillOpacity="0.32" />
          <line x1="-22" y1="-56" x2="-26" y2="56" stroke={corAro} strokeWidth="1.25" />
          <path d="M -22 -58 L -11 -42 L -21 -30 L -31 -40 Z" fill={corAro} fillOpacity="0.55" />
          <path d="M -16 4 L 16 4 M -12 18 L 12 18 M -9 34 L 9 34" stroke={corAro} strokeWidth="0.6" strokeOpacity="0.55" />
        </g>
      )}
      {papel === 'arquiteto' && (
        <g>
          <circle cx="0" cy="-26" r="24" fill="none" stroke={corAro} strokeWidth="0.85" strokeDasharray="3 3" />
          <path
            d="M 0 -42 L 10 -26 L 0 -14 L -10 -26 Z"
            fill="none"
            stroke={corAro}
            strokeWidth="0.8"
          />
          <path
            d="M 0 -48 C -9 -40 -10 -24 -7 -14 L -31 4 L -26 55 L 26 55 L 31 4 L 7 -14 C 10 -24 9 -40 0 -48 Z"
            fill={sombra}
            stroke={corAro}
            strokeWidth="0.9"
          />
          <path
            d="M -22 10 Q 0 -10 22 10 Q 0 34 -22 10 Z"
            fill={corAro}
            fillOpacity="0.16"
            stroke={corAro}
            strokeWidth="0.9"
          />
          <line x1="0" y1="-12" x2="0" y2="42" stroke={corAro} strokeWidth="0.85" strokeOpacity="0.7" />
          <circle cx="0" cy="10" r="4" fill={corAro} fillOpacity="0.65" />
        </g>
      )}
    </g>
  );
}

function OculusArcano({
  raio,
  emAlerta,
  ativo,
  ids,
  onHover,
  onLeave,
}: {
  raio: number;
  emAlerta: boolean;
  ativo: boolean;
  ids: {
    oculusNormal: string;
    oculusAlerta: string;
    oculusAtivo: string;
  };
  onHover: () => void;
  onLeave: () => void;
}) {
  const corOuro = emAlerta ? '#e11d48' : '#c9a24b';
  const corBorda = emAlerta ? '#9f1239' : '#7d5f24';
  const corPupila = emAlerta ? '#fb7185' : ativo ? '#34d399' : '#e8cb80';
  const fillId = emAlerta ? ids.oculusAlerta : ativo ? ids.oculusAtivo : ids.oculusNormal;
  const cuspesOculus = useMemo(() => construirPathCuspes(raio * 0.9, raio * 1.07, 12), [raio]);
  const estrelaArcana = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 7; i += 1) {
      const a = -Math.PI / 2 + ((i * 3) % 7) * ((Math.PI * 2) / 7);
      pts.push(`${(Math.cos(a) * raio * 0.72).toFixed(1)},${(Math.sin(a) * raio * 0.72).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [raio]);

  return (
    <g
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      className="cursor-pointer"
    >
      <circle
        cx="0"
        cy="0"
        r={raio * 1.24}
        fill={emAlerta ? 'rgba(225,29,72,0.16)' : ativo ? 'rgba(45,212,191,0.14)' : 'rgba(201,162,75,0.12)'}
        className={emAlerta ? 'v-catedral-crimson' : 'v-catedral-breathe'}
      />
      <path d={cuspesOculus} fill="#07050c" stroke={corBorda} strokeWidth="2.4" />
      <circle cx="0" cy="0" r={raio * 0.91} fill={`url(#${fillId})`} stroke={corOuro} strokeWidth="2.2" />
      <circle
        cx="0"
        cy="0"
        r={raio * 0.79}
        fill="none"
        stroke={corBorda}
        strokeWidth="1.1"
        strokeDasharray="6 4 2 4"
      />
      <g className="v-catedral-rot-ccw">
        <polygon
          points={estrelaArcana}
          fill="none"
          stroke={corOuro}
          strokeWidth="0.9"
          strokeOpacity={emAlerta ? 0.85 : 0.45}
        />
        <ellipse
          cx="0"
          cy="0"
          rx={raio * 0.7}
          ry={raio * 0.56}
          fill="none"
          stroke={corBorda}
          strokeWidth="0.85"
          strokeOpacity="0.6"
        />
        <ellipse
          cx="0"
          cy="0"
          rx={raio * 0.56}
          ry={raio * 0.7}
          fill="none"
          stroke={corOuro}
          strokeWidth="0.65"
          strokeOpacity="0.35"
        />
      </g>
      <path
        d={`M ${-raio * 0.54} 0 C ${-raio * 0.24} ${-raio * 0.36} ${raio * 0.24} ${-raio * 0.36} ${raio * 0.54} 0 C ${raio * 0.24} ${raio * 0.36} ${-raio * 0.24} ${raio * 0.36} ${-raio * 0.54} 0 Z`}
        fill="#06040a"
        stroke={corOuro}
        strokeWidth="1.5"
      />
      <circle
        cx="0"
        cy="0"
        r={raio * 0.24}
        fill={emAlerta ? '#7f1d1d' : ativo ? '#065f46' : '#3a2c12'}
        stroke={corPupila}
        strokeWidth="1.2"
        className={emAlerta ? 'v-catedral-crimson' : 'v-catedral-breathe'}
      />
      <circle cx="0" cy="0" r={raio * 0.16} fill="#040206" stroke={corOuro} strokeWidth="0.6" strokeOpacity="0.6" />
      <ellipse
        cx="0"
        cy="0"
        rx={raio * 0.042}
        ry={raio * 0.19}
        fill={corPupila}
        fillOpacity={emAlerta ? 0.96 : 0.85}
      />
      {emAlerta && (
        <g stroke="#e11d48" strokeWidth="1.1" fill="none" strokeLinecap="round" className="v-catedral-crimson">
          <path d={construirVeiaRachadura(-raio * 0.88, -raio * 0.28, -raio * 0.3, -raio * 0.08, 1)} />
          <path d={construirVeiaRachadura(raio * 0.86, raio * 0.32, raio * 0.26, raio * 0.12, 2)} />
          <path d={construirVeiaRachadura(raio * 0.16, -raio * 0.9, -raio * 0.04, -raio * 0.32, 3)} />
        </g>
      )}
      <circle cx="0" cy="0" r={raio * 1.08} fill="transparent" />
    </g>
  );
}

export function CatedralCosmicaView({
  projetosVivos,
  projetoInicialSlug,
  swarms,
  filtroSubagentes,
  aoSair,
}: Props) {
  const uid = limparId(useId());
  const ids = useMemo(
    () => ({
      oculusNormal: `cat-oc-n-${uid}`,
      oculusAlerta: `cat-oc-a-${uid}`,
      oculusAtivo: `cat-oc-v-${uid}`,
      lancetRun: `cat-ln-r-${uid}`,
      lancetBlk: `cat-ln-b-${uid}`,
      lancetIdle: `cat-ln-i-${uid}`,
      lancetOff: `cat-ln-o-${uid}`,
      capelaBase: `cat-cp-b-${uid}`,
      capelaRun: `cat-cp-r-${uid}`,
      capelaBlk: `cat-cp-k-${uid}`,
      vidroFiltro: `cat-vf-${uid}`,
    }),
    [uid],
  );

  const [nivel, setNivel] = useState<'macro' | 'individual'>(() =>
    projetoInicialSlug && projetosVivos.some(p => p.slug === projetoInicialSlug)
      ? 'individual'
      : 'macro',
  );
  const [projetoFocoSlug, setProjetoFocoSlug] = useState<string | null>(() =>
    projetoInicialSlug && projetosVivos.some(p => p.slug === projetoInicialSlug)
      ? projetoInicialSlug
      : (projetosVivos[0]?.slug ?? null),
  );
  const [faseTransicao, setFaseTransicao] = useState<'estavel' | 'mergulhando' | 'emergindo' | 'entrando'>('estavel');
  const [sussurro, setSussurro] = useState<SussurroAtivo | null>(null);
  const [hoverNoId, setHoverNoId] = useState<string | null>(null);
  const [pausadoDrag, setPausadoDrag] = useState(false);
  const [abaOculta, setAbaOculta] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [controlesTouchVisiveis, setControlesTouchVisiveis] = useState(false);
  const [agoraMs, setAgoraMs] = useState(() => Date.now());

  const rootRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef({ x: 0, y: 0, s: 1 });
  const rafCameraRef = useRef<number | null>(null);
  const rafLanternaRef = useRef<number | null>(null);
  const lanternaPosRef = useRef({ x: '50%', y: '50%' });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchDistRef = useRef<number | null>(null);
  const dragInicioRef = useRef<{ id: number; x: number; y: number; capturado: boolean } | null>(null);
  const ultimoTapRef = useRef<{ t: number; x: number; y: number; slug: string | null }>({
    t: 0,
    x: 0,
    y: 0,
    slug: null,
  });
  const timerTransicaoRef = useRef<number | null>(null);
  const timerControlesRef = useRef<number | null>(null);
  const emTransicaoRef = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => setAgoraMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onVis = () => setAbaOculta(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    return () => {
      if (rafCameraRef.current !== null) cancelAnimationFrame(rafCameraRef.current);
      if (rafLanternaRef.current !== null) cancelAnimationFrame(rafLanternaRef.current);
      if (timerTransicaoRef.current !== null) window.clearTimeout(timerTransicaoRef.current);
      if (timerControlesRef.current !== null) window.clearTimeout(timerControlesRef.current);
    };
  }, []);

  const aplicarTransformStage = useCallback(() => {
    if (rafCameraRef.current !== null) return;
    rafCameraRef.current = requestAnimationFrame(() => {
      rafCameraRef.current = null;
      const el = stageRef.current;
      if (!el) return;
      const { x, y, s } = cameraRef.current;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
    });
  }, []);

  const recentralizar = useCallback(() => {
    cameraRef.current = { x: 0, y: 0, s: 1 };
    aplicarTransformStage();
  }, [aplicarTransformStage]);

  const mergulharNoProjeto = useCallback(
    (slug: string) => {
      if (emTransicaoRef.current || !projetosVivos.some(p => p.slug === slug)) return;
      emTransicaoRef.current = true;
      setSussurro(null);
      setHoverNoId(null);
      setFaseTransicao('mergulhando');
      if (timerTransicaoRef.current !== null) window.clearTimeout(timerTransicaoRef.current);
      timerTransicaoRef.current = window.setTimeout(() => {
        setProjetoFocoSlug(slug);
        setNivel('individual');
        cameraRef.current = { x: 0, y: 0, s: 1 };
        const el = stageRef.current;
        if (el) el.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
        setFaseTransicao('entrando');
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setFaseTransicao('estavel');
            emTransicaoRef.current = false;
          });
        });
      }, 320);
    },
    [projetosVivos],
  );

  const emergirParaMacro = useCallback(() => {
    if (emTransicaoRef.current) return;
    emTransicaoRef.current = true;
    setSussurro(null);
    setHoverNoId(null);
    setFaseTransicao('emergindo');
    if (timerTransicaoRef.current !== null) window.clearTimeout(timerTransicaoRef.current);
    timerTransicaoRef.current = window.setTimeout(() => {
      setNivel('macro');
      cameraRef.current = { x: 0, y: 0, s: 1 };
      const el = stageRef.current;
      if (el) el.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
      setFaseTransicao('entrando');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setFaseTransicao('estavel');
          emTransicaoRef.current = false;
        });
      });
    }, 320);
  }, []);

  useEffect(() => {
    if (nivel === 'individual' && (!projetoFocoSlug || !projetosVivos.some(p => p.slug === projetoFocoSlug))) {
      setNivel('macro');
      setProjetoFocoSlug(projetosVivos[0]?.slug ?? null);
    }
  }, [nivel, projetoFocoSlug, projetosVivos]);

  const projetoFoco = useMemo(
    () => projetosVivos.find(p => p.slug === projetoFocoSlug) ?? projetosVivos[0] ?? null,
    [projetosVivos, projetoFocoSlug],
  );

  const capelas = useMemo<CapelaLayout[]>(() => {
    const n = projetosVivos.length;
    if (n === 0) return [];
    const rOrbita = n === 1 ? 250 : n === 2 ? 268 : n >= 7 ? 296 : 276;
    const raioCapela = clamp(
      Math.floor((2 * Math.PI * rOrbita) / Math.max(4, n * 2.48)),
      56,
      116,
    );
    return projetosVivos.map((projeto, idx) => {
      const anguloRad =
        n === 1
          ? -Math.PI / 2
          : n === 2
            ? idx === 0
              ? Math.PI
              : 0
            : -Math.PI / 2 + (idx * Math.PI * 2) / n;
      const x = Math.cos(anguloRad) * rOrbita;
      const y = Math.sin(anguloRad) * rOrbita;
      const temBloqueado = projeto.nos.some(no => no.estado === 'BLOCKED');
      const subagentes: SubagenteConversa[] = [];
      const workersAtivos: Array<{ id: string; papel: string }> = [];
      for (const no of projeto.nos) {
        const filtrados = filtrarSubagentesTorre(no.subagentes, filtroSubagentes, agoraMs);
        subagentes.push(...filtrados);
        const sw = encontrarSwarmDoNo(no, projeto.slug, swarms);
        if (sw) {
          for (const w of sw.workers) {
            if (w.estado === 'working') {
              workersAtivos.push({ id: `${sw.id}-${w.id}`, papel: w.papel });
            }
          }
        }
      }
      return {
        projeto,
        x,
        y,
        anguloRad,
        raio: raioCapela,
        temBloqueado,
        subagentes,
        workersAtivos,
      };
    });
  }, [projetosVivos, filtroSubagentes, agoraMs, swarms]);

  const capelasRef = useRef<CapelaLayout[]>([]);
  capelasRef.current = capelas;

  const dadosIndividual = useMemo(() => {
    if (!projetoFoco) {
      return {
        orq: null as NoEquipe | null,
        orqSubagentes: [] as SubagenteConversa[],
        orqWorkers: [] as Array<{ id: string; papel: string }>,
        lancetas: [] as LancetaLayout[],
        temBloqueadoGlobal: false,
      };
    }
    const orq = projetoFoco.nos.find(n => n.tipo === 'orquestrador') ?? projetoFoco.nos[0] ?? null;
    const demais = projetoFoco.nos.filter(n => n !== orq);
    const ordenados = [
      ...demais.filter(n => n.tipo === 'time'),
      ...demais.filter(n => n.tipo === 'nucleo'),
      ...demais.filter(n => n.tipo === 'temporario' || Boolean(n.temporario)),
    ];
    const count = ordenados.length;
    const rBase = 148;
    const rTopo = count > 10 ? 404 : 382;
    const passo = (Math.PI * 2) / Math.max(1, count);
    const meiaAng = clamp(passo * 0.34, 0.14, 0.34);
    const meiaLargBase = clamp(Math.sin(meiaAng) * rBase * 0.86, 20, 44);
    const meiaLargOmbro = clamp(Math.sin(meiaAng) * (rBase + (rTopo - rBase) * 0.68) * 0.88, 36, 76);

    const lancetas: LancetaLayout[] = ordenados.map((no, idx) => {
      const anguloRad = -Math.PI / 2 + idx * passo;
      const anguloGraus = (anguloRad * 180) / Math.PI + 90;
      const sw = encontrarSwarmDoNo(no, projetoFoco.slug, swarms);
      const workersAtivos = sw
        ? sw.workers.filter(w => w.estado === 'working').map(w => ({ id: `${sw.id}-${w.id}`, papel: w.papel }))
        : [];
      return {
        no,
        anguloRad,
        anguloGraus,
        rBase,
        rTopo,
        meiaLargBase,
        meiaLargOmbro,
        papelSilhueta: escolherSilhueta(no, idx),
        subagentes: filtrarSubagentesTorre(no.subagentes, filtroSubagentes, agoraMs),
        workersAtivos,
        ancoraX: Math.cos(anguloRad) * rBase,
        ancoraY: Math.sin(anguloRad) * rBase,
        pontaX: Math.cos(anguloRad) * rTopo,
        pontaY: Math.sin(anguloRad) * rTopo,
      };
    });

    const orqSwarm = orq ? encontrarSwarmDoNo(orq, projetoFoco.slug, swarms) : undefined;
    return {
      orq,
      orqSubagentes: orq ? filtrarSubagentesTorre(orq.subagentes, filtroSubagentes, agoraMs) : [],
      orqWorkers: orqSwarm
        ? orqSwarm.workers
            .filter(w => w.estado === 'working')
            .map(w => ({ id: `${orqSwarm.id}-${w.id}`, papel: w.papel }))
        : [],
      lancetas,
      temBloqueadoGlobal: projetoFoco.nos.some(n => n.estado === 'BLOCKED'),
    };
  }, [projetoFoco, swarms, filtroSubagentes, agoraMs]);

  const avaliarLimiaresZoom = useCallback(
    (clientX: number, clientY: number) => {
      if (emTransicaoRef.current) return;
      const vp = viewportRef.current;
      if (!vp) return;
      const c = cameraRef.current;
      if (nivel === 'macro' && c.s >= LIMIAR_MERGULHO && capelasRef.current.length > 0) {
        const rect = vp.getBoundingClientRect();
        const px = clientX - (rect.left + rect.width / 2);
        const py = clientY - (rect.top + rect.height / 2);
        const escalaBase = Math.min(rect.width, rect.height) / (VIEWBOX_METADE * 2);
        const svgX = (px - c.x) / (c.s * escalaBase);
        const svgY = (py - c.y) / (c.s * escalaBase);
        let melhor: CapelaLayout | null = null;
        let melhorDist = Infinity;
        for (const cap of capelasRef.current) {
          const d = Math.hypot(svgX - cap.x, svgY - cap.y);
          if (d < melhorDist) {
            melhorDist = d;
            melhor = cap;
          }
        }
        if (melhor && (melhorDist <= melhor.raio * 2.15 || c.s >= 2.25)) {
          mergulharNoProjeto(melhor.projeto.slug);
        }
      } else if (nivel === 'individual' && c.s <= LIMIAR_EMERGIR) {
        emergirParaMacro();
      }
    },
    [nivel, mergulharNoProjeto, emergirParaMacro],
  );

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (emTransicaoRef.current) return;
      const rect = vp.getBoundingClientRect();
      const px = e.clientX - (rect.left + rect.width / 2);
      const py = e.clientY - (rect.top + rect.height / 2);
      const c = cameraRef.current;
      const fator = clamp(Math.exp(-e.deltaY * 0.00145), 0.82, 1.24);
      const nextS = clamp(c.s * fator, ESCALA_MIN, ESCALA_MAX);
      const razao = nextS / c.s;
      cameraRef.current = {
        x: px - (px - c.x) * razao,
        y: py - (py - c.y) * razao,
        s: nextS,
      };
      aplicarTransformStage();
      avaliarLimiaresZoom(e.clientX, e.clientY);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [aplicarTransformStage, avaliarLimiaresZoom]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === '0' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        recentralizar();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [recentralizar]);

  const atualizarLanterna = useCallback((clientX: number, clientY: number) => {
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    lanternaPosRef.current = {
      x: `${((clientX - rect.left) / (rect.width || 1) * 100).toFixed(2)}%`,
      y: `${((clientY - rect.top) / (rect.height || 1) * 100).toFixed(2)}%`,
    };
    if (rafLanternaRef.current !== null) return;
    rafLanternaRef.current = requestAnimationFrame(() => {
      rafLanternaRef.current = null;
      const root = rootRef.current;
      if (!root) return;
      root.style.setProperty('--mx', lanternaPosRef.current.x);
      root.style.setProperty('--my', lanternaPosRef.current.y);
    });
  }, []);

  const revelarControlesMobile = useCallback(() => {
    setControlesTouchVisiveis(true);
    if (timerControlesRef.current !== null) window.clearTimeout(timerControlesRef.current);
    timerControlesRef.current = window.setTimeout(() => setControlesTouchVisiveis(false), 3000);
  }, []);

  const encontrarCapelaNoPonto = useCallback((clientX: number, clientY: number): CapelaLayout | null => {
    const vp = viewportRef.current;
    if (!vp || capelasRef.current.length === 0) return null;
    const rect = vp.getBoundingClientRect();
    const px = clientX - (rect.left + rect.width / 2);
    const py = clientY - (rect.top + rect.height / 2);
    const c = cameraRef.current;
    const escalaBase = Math.min(rect.width, rect.height) / (VIEWBOX_METADE * 2);
    const svgX = (px - c.x) / (c.s * escalaBase);
    const svgY = (py - c.y) / (c.s * escalaBase);
    let melhor: CapelaLayout | null = null;
    let melhorDist = Infinity;
    for (const cap of capelasRef.current) {
      const d = Math.hypot(svgX - cap.x, svgY - cap.y);
      if (d <= cap.raio * 1.28 && d < melhorDist) {
        melhorDist = d;
        melhor = cap;
      }
    }
    return melhor;
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.pointerType === 'touch' && e.clientX > rect.right - 140 && e.clientY < rect.top + 80) {
      revelarControlesMobile();
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 1) {
      dragInicioRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, capturado: false };
      pinchDistRef.current = null;
    } else if (pointersRef.current.size === 2) {
      for (const pid of pointersRef.current.keys()) {
        if (!e.currentTarget.hasPointerCapture(pid)) {
          try {
            e.currentTarget.setPointerCapture(pid);
          } catch {
          }
        }
      }
      if (dragInicioRef.current) dragInicioRef.current.capturado = true;
      setPausadoDrag(true);
      const pts = Array.from(pointersRef.current.values());
      pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    atualizarLanterna(e.clientX, e.clientY);
    if (!pointersRef.current.has(e.pointerId)) return;
    const anterior = pointersRef.current.get(e.pointerId)!;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      const inicio = dragInicioRef.current;
      if (inicio && inicio.id === e.pointerId && !inicio.capturado) {
        if (Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) < 6) return;
        inicio.capturado = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
        }
        setPausadoDrag(true);
      }
      const dx = e.clientX - anterior.x;
      const dy = e.clientY - anterior.y;
      cameraRef.current = {
        ...cameraRef.current,
        x: cameraRef.current.x + dx,
        y: cameraRef.current.y + dy,
      };
      aplicarTransformStage();
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      if (pinchDistRef.current && pinchDistRef.current > 8) {
        const vp = viewportRef.current;
        if (vp) {
          const rect = vp.getBoundingClientRect();
          const px = midX - (rect.left + rect.width / 2);
          const py = midY - (rect.top + rect.height / 2);
          const c = cameraRef.current;
          const nextS = clamp(c.s * (dist / pinchDistRef.current), ESCALA_MIN, ESCALA_MAX);
          const razao = nextS / c.s;
          cameraRef.current = {
            x: px - (px - c.x) * razao,
            y: py - (py - c.y) * razao,
            s: nextS,
          };
          aplicarTransformStage();
          avaliarLimiaresZoom(midX, midY);
        }
      }
      pinchDistRef.current = dist;
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
      }
    }
    pointersRef.current.delete(e.pointerId);
    if (dragInicioRef.current?.id === e.pointerId) dragInicioRef.current = null;
    if (pointersRef.current.size < 2) pinchDistRef.current = null;
    if (pointersRef.current.size === 0) setPausadoDrag(false);
    if (e.pointerType === 'touch') {
      const agora = Date.now();
      const ant = ultimoTapRef.current;
      const dist = Math.hypot(e.clientX - ant.x, e.clientY - ant.y);
      const capelaAlvo =
        (e.target as Element | null)?.closest('[data-capela-slug]')?.getAttribute('data-capela-slug') ??
        encontrarCapelaNoPonto(e.clientX, e.clientY)?.projeto.slug ??
        null;
      if (agora - ant.t < 320 && dist < 24) {
        if (nivel === 'macro' && capelaAlvo) {
          mergulharNoProjeto(capelaAlvo);
        } else if (nivel === 'individual' && !capelaAlvo) {
          emergirParaMacro();
        }
        ultimoTapRef.current = { t: 0, x: 0, y: 0, slug: null };
      } else {
        ultimoTapRef.current = { t: agora, x: e.clientX, y: e.clientY, slug: capelaAlvo };
      }
    }
  };

  const cuspesExternos = useMemo(() => construirPathCuspes(452, 492, 24), []);
  const arcosOgivais = useMemo(() => construirPathCuspes(398, 434, 16), []);
  const cuspesInternos = useMemo(() => construirPathCuspes(126, 146, 12), []);

  const totalAprGlobal = useMemo(
    () => projetosVivos.reduce((acc, p) => acc + p.pendentesApr, 0),
    [projetosVivos],
  );
  const totalRunningGlobal = useMemo(
    () => projetosVivos.reduce((acc, p) => acc + p.runningCount, 0),
    [projetosVivos],
  );
  const algumBloqueadoGlobal = useMemo(
    () => projetosVivos.some(p => p.nos.some(n => n.estado === 'BLOCKED')),
    [projetosVivos],
  );

  const emAlertaVisual =
    nivel === 'macro'
      ? totalAprGlobal > 0 || algumBloqueadoGlobal
      : Boolean(projetoFoco && (projetoFoco.pendentesApr > 0 || dadosIndividual.temBloqueadoGlobal));
  const emAtividadeVisual =
    nivel === 'macro'
      ? totalRunningGlobal > 0
      : Boolean(projetoFoco && projetoFoco.runningCount > 0);

  const estiloTransicao =
    faseTransicao === 'mergulhando'
      ? 'opacity-0 scale-125'
      : faseTransicao === 'emergindo'
        ? 'opacity-0 scale-75'
        : faseTransicao === 'entrando'
          ? 'opacity-0 scale-95'
          : 'opacity-100 scale-100';

  const pausarAnimacoes = pausadoDrag || abaOculta;

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Catedral Cósmica"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={e => {
        if ((e.target as HTMLElement | null)?.closest('button')) return;
        if (nivel === 'macro') {
          const slugDom = (e.target as Element | null)?.closest('[data-capela-slug]')?.getAttribute('data-capela-slug');
          const slug = slugDom ?? encontrarCapelaNoPonto(e.clientX, e.clientY)?.projeto.slug;
          if (slug) mergulharNoProjeto(slug);
          return;
        }
        if (nivel === 'individual') emergirParaMacro();
      }}
      className={`fixed inset-0 z-50 overflow-hidden select-none touch-none bg-[#050408] ${
        pausarAnimacoes ? 'v-anim-paused' : ''
      }`}
      style={{
        backgroundImage: emAlertaVisual
          ? 'radial-gradient(ellipse 68% 58% at 50% 48%, rgba(159, 18, 57, 0.16), rgba(38, 12, 52, 0.14) 44%, #050408 82%)'
          : 'radial-gradient(ellipse 72% 62% at 50% 48%, rgba(46, 16, 68, 0.2), rgba(159, 18, 57, 0.06) 46%, #050408 84%)',
      }}
    >
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage: emAlertaVisual
            ? 'radial-gradient(circle 430px at var(--mx, 50%) var(--my, 50%), rgba(201, 162, 75, 0.15), rgba(225, 29, 72, 0.08) 38%, rgba(45, 212, 191, 0.03) 60%, transparent 78%)'
            : 'radial-gradient(circle 430px at var(--mx, 50%) var(--my, 50%), rgba(201, 162, 75, 0.17), rgba(45, 212, 191, 0.07) 36%, rgba(88, 28, 135, 0.05) 58%, transparent 78%)',
        }}
      />

      <div
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 50%, transparent 42%, rgba(3, 2, 6, 0.72) 78%, rgba(2, 1, 4, 0.94) 100%)',
        }}
      />

      <div
        ref={viewportRef}
        className="relative h-full w-full flex items-center justify-center overflow-hidden"
      >
        <div
          ref={stageRef}
          className="h-full w-full flex items-center justify-center"
          style={{
            transform: 'translate3d(0px, 0px, 0) scale(1)',
            willChange: 'transform',
          }}
        >
          <div
            className={`h-full w-full flex items-center justify-center transition-[opacity,transform] duration-300 ease-out ${estiloTransicao}`}
          >
            <svg
              viewBox={`-${VIEWBOX_METADE} -${VIEWBOX_METADE} ${VIEWBOX_METADE * 2} ${VIEWBOX_METADE * 2}`}
              preserveAspectRatio="xMidYMid meet"
              className="w-full h-full max-w-[100vmin] max-h-[100vmin] overflow-visible"
            >
              <defs>
                <radialGradient id={ids.oculusNormal} cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#2a1f36" />
                  <stop offset="55%" stopColor="#120c1c" />
                  <stop offset="100%" stopColor="#050408" />
                </radialGradient>
                <radialGradient id={ids.oculusAtivo} cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#0f766e" stopOpacity="0.88" />
                  <stop offset="52%" stopColor="#132a2c" />
                  <stop offset="100%" stopColor="#050408" />
                </radialGradient>
                <radialGradient id={ids.oculusAlerta} cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#be123c" stopOpacity="0.95" />
                  <stop offset="48%" stopColor="#4c0519" />
                  <stop offset="100%" stopColor="#0a0308" />
                </radialGradient>
                <radialGradient id={ids.lancetRun} cx="50%" cy="42%" r="68%">
                  <stop offset="0%" stopColor="#34d399" stopOpacity="0.92" />
                  <stop offset="42%" stopColor="#2dd4bf" stopOpacity="0.64" />
                  <stop offset="78%" stopColor="#0a423a" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#051c1a" stopOpacity="0.95" />
                </radialGradient>
                <radialGradient id={ids.lancetBlk} cx="50%" cy="42%" r="68%">
                  <stop offset="0%" stopColor="#e11d48" stopOpacity="0.88" />
                  <stop offset="45%" stopColor="#9f1239" stopOpacity="0.72" />
                  <stop offset="86%" stopColor="#3a0716" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="#140308" stopOpacity="0.98" />
                </radialGradient>
                <linearGradient id={ids.lancetIdle} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#1c1528" stopOpacity="0.88" />
                  <stop offset="55%" stopColor="#0d0a15" stopOpacity="0.94" />
                  <stop offset="100%" stopColor="#07050c" stopOpacity="0.98" />
                </linearGradient>
                <linearGradient id={ids.lancetOff} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#0c0a12" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#040307" stopOpacity="0.99" />
                </linearGradient>
                <radialGradient id={ids.capelaBase} cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#1f162a" />
                  <stop offset="70%" stopColor="#0d0914" />
                  <stop offset="100%" stopColor="#050408" />
                </radialGradient>
                <radialGradient id={ids.capelaRun} cx="50%" cy="50%" r="58%">
                  <stop offset="0%" stopColor="#34d399" stopOpacity="0.42" />
                  <stop offset="55%" stopColor="#0d4a41" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#050408" stopOpacity="0.95" />
                </radialGradient>
                <radialGradient id={ids.capelaBlk} cx="50%" cy="50%" r="58%">
                  <stop offset="0%" stopColor="#e11d48" stopOpacity="0.52" />
                  <stop offset="58%" stopColor="#4c0519" stopOpacity="0.72" />
                  <stop offset="100%" stopColor="#0a0308" stopOpacity="0.96" />
                </radialGradient>
              </defs>

              <g>
                <circle cx="0" cy="0" r="502" fill="#07050c" fillOpacity="0.42" stroke="#1b1424" strokeWidth="14" />
                <circle cx="0" cy="0" r="494" fill="none" stroke="#7d5f24" strokeWidth="1.6" strokeOpacity="0.55" />
                <circle cx="0" cy="0" r="446" fill="none" stroke="#7d5f24" strokeWidth="1" strokeOpacity="0.34" />
                {Array.from({ length: 24 }).map((_, i) => {
                  const a = (i * Math.PI * 2) / 24;
                  const aDesv = a + (i % 2 === 0 ? 0.045 : -0.045);
                  return (
                    <line
                      key={i}
                      x1={(Math.cos(a) * 142).toFixed(1)}
                      y1={(Math.sin(a) * 142).toFixed(1)}
                      x2={(Math.cos(aDesv) * 452).toFixed(1)}
                      y2={(Math.sin(aDesv) * 452).toFixed(1)}
                      stroke="#7d5f24"
                      strokeWidth={i % 2 === 0 ? '1' : '0.55'}
                      strokeOpacity={i % 2 === 0 ? '0.28' : '0.16'}
                    />
                  );
                })}
              </g>

              <g className="v-catedral-rot-cw">
                <path
                  d={cuspesExternos}
                  fill="none"
                  stroke="#c9a24b"
                  strokeWidth="1.7"
                  strokeOpacity="0.52"
                />
                <ellipse
                  cx="0"
                  cy="0"
                  rx="438"
                  ry="418"
                  fill="none"
                  stroke="#7d5f24"
                  strokeWidth="1.15"
                  strokeOpacity="0.4"
                />
                <ellipse
                  cx="0"
                  cy="0"
                  rx="416"
                  ry="436"
                  fill="none"
                  stroke={emAlertaVisual ? '#9f1239' : '#c9a24b'}
                  strokeWidth="0.9"
                  strokeOpacity="0.32"
                  strokeDasharray="18 8 4 8"
                />
                {Array.from({ length: 12 }).map((_, i) => {
                  const a = (i * Math.PI * 2) / 12;
                  const cx = Math.cos(a) * 468;
                  const cy = Math.sin(a) * 468;
                  return (
                    <g key={i} transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${((a * 180) / Math.PI + 90).toFixed(1)})`}>
                      <polygon
                        points="0,-11 6,0 0,11 -6,0"
                        fill="#0a0810"
                        stroke="#c9a24b"
                        strokeWidth="1.1"
                        strokeOpacity="0.62"
                      />
                      <circle cx="0" cy="0" r="2" fill={emAlertaVisual ? '#e11d48' : '#c9a24b'} fillOpacity="0.7" />
                    </g>
                  );
                })}
              </g>

              <g className="v-catedral-rot-ccw">
                <path
                  d={arcosOgivais}
                  fill="none"
                  stroke={emAlertaVisual ? '#9f1239' : '#7d5f24'}
                  strokeWidth="1.3"
                  strokeOpacity="0.46"
                />
                <circle
                  cx="0"
                  cy="0"
                  r="386"
                  fill="none"
                  stroke="#c9a24b"
                  strokeWidth="0.75"
                  strokeOpacity="0.28"
                  strokeDasharray="2 10 24 6"
                />
                <path
                  d={cuspesInternos}
                  fill="none"
                  stroke="#c9a24b"
                  strokeWidth="1"
                  strokeOpacity="0.4"
                />
                {Array.from({ length: 8 }).map((_, i) => {
                  const a1 = (i * Math.PI * 2) / 8;
                  const a2 = ((i + 3) * Math.PI * 2) / 8;
                  return (
                    <path
                      key={i}
                      d={`M ${(Math.cos(a1) * 408).toFixed(1)} ${(Math.sin(a1) * 408).toFixed(1)} Q 0 0 ${(Math.cos(a2) * 408).toFixed(1)} ${(Math.sin(a2) * 408).toFixed(1)}`}
                      fill="none"
                      stroke="#7d5f24"
                      strokeWidth="0.7"
                      strokeOpacity="0.18"
                    />
                  );
                })}
              </g>

              {nivel === 'macro' && (
                <g>
                  {capelas.map((cap, idx) => {
                    const bordaR = 98;
                    const x1 = Math.cos(cap.anguloRad) * bordaR;
                    const y1 = Math.sin(cap.anguloRad) * bordaR;
                    const x2 = Math.cos(cap.anguloRad + Math.PI) * (cap.raio * 0.92) + cap.x;
                    const y2 = Math.sin(cap.anguloRad + Math.PI) * (cap.raio * 0.92) + cap.y;
                    const dFilamento = construirFilamentoOrganico(x1, y1, x2, y2, idx + 1);
                    const dFilamentoEco = construirFilamentoOrganico(x1, y1, x2, y2, idx + 4);
                    const alertaCap = cap.projeto.pendentesApr > 0 || cap.temBloqueado;
                    const ativaCap = cap.projeto.runningCount > 0;
                    const corVeia = alertaCap ? '#e11d48' : ativaCap ? '#34d399' : '#7d5f24';
                    return (
                      <g key={`veia-${cap.projeto.slug}`}>
                        <path
                          d={dFilamento}
                          fill="none"
                          stroke="#7d5f24"
                          strokeWidth="3.2"
                          strokeOpacity="0.34"
                        />
                        <path
                          d={dFilamentoEco}
                          fill="none"
                          stroke={corVeia}
                          strokeWidth="0.9"
                          strokeOpacity={alertaCap || ativaCap ? '0.45' : '0.18'}
                        />
                        {(ativaCap || alertaCap) && (
                          <path
                            d={dFilamento}
                            fill="none"
                            stroke={alertaCap ? '#e11d48' : '#34d399'}
                            strokeWidth={alertaCap ? '2.1' : '1.9'}
                            strokeDasharray="16 20"
                            strokeLinecap="round"
                            className={alertaCap ? 'v-catedral-crimson v-catedral-filament' : 'v-catedral-filament'}
                          />
                        )}
                        {alertaCap && (
                          <path
                            d={construirVeiaRachadura(x1, y1, x2, y2, idx + 9)}
                            fill="none"
                            stroke="#fb7185"
                            strokeWidth="0.95"
                            strokeOpacity="0.72"
                            className="v-catedral-crimson"
                          />
                        )}
                      </g>
                    );
                  })}

                  <OculusArcano
                    raio={94}
                    emAlerta={totalAprGlobal > 0 || algumBloqueadoGlobal}
                    ativo={totalRunningGlobal > 0}
                    ids={ids}
                    onHover={() =>
                      setSussurro({
                        nome: 'Core Vitral',
                        estado:
                          totalAprGlobal > 0
                            ? 'aprovação pendente'
                            : totalRunningGlobal > 0
                              ? 'em curso'
                              : 'vigília',
                        tom: totalAprGlobal > 0 ? 'carmesim' : totalRunningGlobal > 0 ? 'eter' : 'ouro',
                      })
                    }
                    onLeave={() => setSussurro(null)}
                  />

                  {capelas.map((cap, idx) => {
                    const alertaCap = cap.projeto.pendentesApr > 0 || cap.temBloqueado;
                    const ativaCap = cap.projeto.runningCount > 0;
                    const corAro = alertaCap ? '#e11d48' : cap.projeto.ehCore ? '#e3c06c' : '#c9a24b';
                    const cuspesCapela = construirPathCuspes(
                      cap.raio * 0.94,
                      cap.raio * 1.1,
                      Math.max(6, Math.min(12, cap.projeto.nos.length + 4)),
                    );
                    const petalas = construirPathPetalasCapela(
                      Math.max(1, cap.projeto.nos.length),
                      cap.raio * 0.24,
                      cap.raio * 0.86,
                    );
                    const bgCapela = alertaCap ? ids.capelaBlk : ativaCap ? ids.capelaRun : ids.capelaBase;
                    return (
                      <g
                        key={cap.projeto.slug}
                        data-capela-slug={cap.projeto.slug}
                        transform={`translate(${cap.x.toFixed(1)} ${cap.y.toFixed(1)})`}
                        className="cursor-pointer"
                        onDoubleClick={e => {
                          e.stopPropagation();
                          mergulharNoProjeto(cap.projeto.slug);
                        }}
                        onMouseEnter={() =>
                          setSussurro({
                            nome: cap.projeto.nome,
                            estado: alertaCap
                              ? 'fendido'
                              : ativaCap
                                ? 'em curso'
                                : 'latente',
                            tom: alertaCap ? 'carmesim' : ativaCap ? 'eter' : 'ouro',
                          })
                        }
                        onMouseLeave={() => setSussurro(null)}
                      >
                        <circle
                          cx="0"
                          cy="0"
                          r={cap.raio * 1.24}
                          fill={alertaCap ? 'rgba(225,29,72,0.12)' : ativaCap ? 'rgba(52,211,153,0.1)' : 'rgba(201,162,75,0.06)'}
                          className={alertaCap ? 'v-catedral-crimson' : ativaCap ? 'v-catedral-breathe' : ''}
                        />
                        <path
                          d={cuspesCapela}
                          fill="#08060c"
                          stroke={alertaCap ? '#9f1239' : '#7d5f24'}
                          strokeWidth="1.9"
                        />
                        <circle
                          cx="0"
                          cy="0"
                          r={cap.raio * 0.93}
                          fill={`url(#${bgCapela})`}
                          stroke={corAro}
                          strokeWidth={cap.projeto.ehCore ? '2.2' : '1.5'}
                        />

                        {cap.projeto.nos.map((no, nIdx) => {
                          const pet = petalas[nIdx];
                          if (!pet) return null;
                          const fillPet =
                            no.estado === 'RUNNING'
                              ? '#34d399'
                              : no.estado === 'BLOCKED'
                                ? '#e11d48'
                                : no.estado === 'OFFLINE'
                                  ? '#0a080f'
                                  : '#1b1526';
                          const fillOp =
                            no.estado === 'RUNNING'
                              ? 0.82
                              : no.estado === 'BLOCKED'
                                ? 0.8
                                : no.estado === 'OFFLINE'
                                  ? 0.9
                                  : 0.72;
                          return (
                            <path
                              key={no.id}
                              d={pet.d}
                              fill={fillPet}
                              fillOpacity={fillOp}
                              stroke="#07050b"
                              strokeWidth="2.1"
                              className={
                                no.estado === 'RUNNING'
                                  ? 'v-catedral-breathe'
                                  : no.estado === 'BLOCKED'
                                    ? 'v-catedral-crimson'
                                    : ''
                              }
                            />
                          );
                        })}

                        <circle
                          cx="0"
                          cy="0"
                          r={cap.raio * 0.22}
                          fill={alertaCap ? '#9f1239' : ativaCap ? '#0f766e' : '#1b1320'}
                          stroke={corAro}
                          strokeWidth="1.5"
                        />
                        <circle
                          cx="0"
                          cy="0"
                          r={cap.raio * 0.08}
                          fill={alertaCap ? '#fb7185' : ativaCap ? '#34d399' : '#c9a24b'}
                        />

                        {alertaCap && (
                          <g stroke="#fb7185" strokeWidth="1" fill="none" className="v-catedral-crimson">
                            <path d={construirVeiaRachadura(-cap.raio * 0.84, -cap.raio * 0.24, cap.raio * 0.12, cap.raio * 0.08, idx + 3)} />
                            <path d={construirVeiaRachadura(cap.raio * 0.68, -cap.raio * 0.45, cap.raio * 0.08, cap.raio * 0.56, idx + 7)} />
                          </g>
                        )}

                        {cap.subagentes.map((sub, sIdx) => {
                          const totalS = cap.subagentes.length;
                          const anel = Math.floor(sIdx / 12);
                          const pos = sIdx % 12;
                          const denom = Math.min(12, totalS - anel * 12) || 1;
                          const ang = -Math.PI / 2 + (pos * Math.PI * 2) / denom + anel * 0.28 + idx * 0.3;
                          const dist = cap.raio + 22 + anel * 13;
                          const sx = Math.cos(ang) * dist;
                          const sy = Math.sin(ang) * dist;
                          const rot = (ang * 180) / Math.PI + 90;
                          const subRun = sub.estado === 'RUNNING';
                          return (
                            <g
                              key={sub.conversationId}
                              transform={`translate(${sx.toFixed(1)} ${sy.toFixed(1)}) rotate(${rot.toFixed(1)})`}
                              onMouseEnter={ev => {
                                ev.stopPropagation();
                                setSussurro({
                                  nome: sub.nome,
                                  estado: subRun ? 'em curso' : 'eco',
                                  tom: subRun ? 'eter' : 'ouro',
                                });
                              }}
                              onMouseLeave={() => setSussurro(null)}
                            >
                              <polygon
                                points="0,-7.5 4.2,4.5 -4.2,4.5"
                                fill={subRun ? '#34d399' : '#c9a24b'}
                                fillOpacity={subRun ? 0.9 : 0.48}
                                stroke={subRun ? '#2dd4bf' : '#7d5f24'}
                                strokeWidth="0.7"
                                className={subRun ? 'v-catedral-breathe' : ''}
                              />
                            </g>
                          );
                        })}

                        {cap.workersAtivos.map((wk, wIdx) => {
                          const denom = Math.max(1, cap.workersAtivos.length);
                          const ang = Math.PI / 2 + (wIdx * Math.PI * 2) / denom;
                          const dist = cap.raio + 13;
                          const wx = Math.cos(ang) * dist;
                          const wy = Math.sin(ang) * dist;
                          const rot = (ang * 180) / Math.PI + 90;
                          return (
                            <g
                              key={wk.id}
                              transform={`translate(${wx.toFixed(1)} ${wy.toFixed(1)}) rotate(${rot.toFixed(1)})`}
                              onMouseEnter={ev => {
                                ev.stopPropagation();
                                setSussurro({ nome: wk.papel, estado: 'em curso', tom: 'eter' });
                              }}
                              onMouseLeave={() => setSussurro(null)}
                            >
                              <polygon points="0,-4.5 2.4,3.5 -2.4,3.5" fill="#2dd4bf" fillOpacity="0.88" />
                            </g>
                          );
                        })}

                        <circle cx="0" cy="0" r={cap.raio * 1.12} fill="transparent" />
                      </g>
                    );
                  })}
                </g>
              )}

              {nivel === 'individual' && (
                <g>
                  {dadosIndividual.lancetas.map((lan, idx) => {
                    const no = lan.no;
                    const ativo = no.estado === 'RUNNING';
                    const bloqueado = no.estado === 'BLOCKED';
                    const offline = no.estado === 'OFFLINE';
                    const alertaProjeto = Boolean(projetoFoco && projetoFoco.pendentesApr > 0);
                    const emHover = hoverNoId === no.id;
                    const dLanceta = construirPathLanceta(
                      lan.rBase,
                      lan.rTopo,
                      lan.meiaLargBase,
                      lan.meiaLargOmbro,
                    );
                    const dLancetaInterna = construirPathLanceta(
                      lan.rBase + 10,
                      lan.rTopo - 14,
                      lan.meiaLargBase - 6,
                      lan.meiaLargOmbro - 7,
                    );
                    const xOrq = Math.cos(lan.anguloRad) * 104;
                    const yOrq = Math.sin(lan.anguloRad) * 104;
                    const dFilamento = construirFilamentoOrganico(xOrq, yOrq, lan.ancoraX, lan.ancoraY, idx + 2);
                    const clipId = `cat-cl-${uid}-${idx}`;
                    const glassFill = ativo
                      ? ids.lancetRun
                      : bloqueado
                        ? ids.lancetBlk
                        : offline
                          ? ids.lancetOff
                          : ids.lancetIdle;
                    const corChumbo = bloqueado
                      ? '#e11d48'
                      : ativo
                        ? '#34d399'
                        : no.temporario
                          ? '#2dd4bf'
                          : '#c9a24b';
                    const yCentroSilhueta = -(lan.rBase + (lan.rTopo - lan.rBase) * 0.48);
                    const radLanceta = (lan.anguloGraus * Math.PI) / 180;
                    const cosA = Math.abs(Math.cos(radLanceta));
                    const sinA = Math.abs(Math.sin(radLanceta));
                    const availW = Math.max(40, (lan.meiaLargBase * 0.35 + lan.meiaLargOmbro * 0.65 - 7) * 1.88);
                    const availH = Math.max(54, (lan.rTopo - lan.rBase - 78) * 0.88);
                    const projW = 68 * cosA + 114 * sinA;
                    const projH = 68 * sinA + 114 * cosA;
                    const escalaSilhueta = clamp(Math.min(availW / projW, availH / projH), 0.48, 1.06);
                    const opacSilhueta = ativo ? 0.92 : bloqueado ? 0.85 : emHover ? 0.28 : 0.035;
                    const corAroSilhueta = ativo ? '#6ee7b7' : bloqueado ? '#fda4af' : '#c9a24b';

                    return (
                      <g key={no.id}>
                        <clipPath id={clipId}>
                          <path d={dLancetaInterna} />
                        </clipPath>

                        <path
                          d={dFilamento}
                          fill="none"
                          stroke="#7d5f24"
                          strokeWidth="3"
                          strokeOpacity="0.34"
                        />
                        {(ativo || bloqueado || alertaProjeto) && (
                          <path
                            d={dFilamento}
                            fill="none"
                            stroke={bloqueado ? '#e11d48' : ativo ? '#34d399' : '#9f1239'}
                            strokeWidth={ativo || bloqueado ? '2' : '1.1'}
                            strokeDasharray={ativo ? '14 16' : '8 14'}
                            strokeLinecap="round"
                            className={
                              bloqueado || (!ativo && alertaProjeto)
                                ? 'v-catedral-crimson v-catedral-filament'
                                : 'v-catedral-filament'
                            }
                          />
                        )}

                        <g
                          transform={`rotate(${lan.anguloGraus.toFixed(2)})`}
                          className="cursor-pointer"
                          onMouseEnter={() => {
                            setHoverNoId(no.id);
                            setSussurro({
                              nome: no.nome,
                              estado: ativo
                                ? 'em curso'
                                : bloqueado
                                  ? 'fendido'
                                  : offline
                                    ? 'ausente'
                                    : 'latente',
                              tom: bloqueado ? 'carmesim' : ativo ? 'eter' : offline ? 'cinza' : 'ouro',
                            });
                          }}
                          onMouseLeave={() => {
                            setHoverNoId(null);
                            setSussurro(null);
                          }}
                        >
                          <path
                            d={dLanceta}
                            fill="#06040a"
                            stroke={bloqueado ? '#9f1239' : ativo ? '#2dd4bf' : '#7d5f24'}
                            strokeWidth={emHover ? '3.4' : '2.6'}
                          />
                          <path
                            d={dLancetaInterna}
                            fill={`url(#${glassFill})`}
                            stroke={corChumbo}
                            strokeWidth="1.2"
                            strokeOpacity={ativo || bloqueado ? 0.85 : emHover ? 0.65 : 0.4}
                            strokeDasharray={no.temporario ? '5 4' : undefined}
                            className={ativo ? 'v-catedral-breathe' : bloqueado ? 'v-catedral-crimson' : ''}
                          />

                          <g clipPath={`url(#${clipId})`}>
                            {Array.from({ length: 8 }).map((_, gIdx) => {
                              const yy = -lan.rBase - gIdx * ((lan.rTopo - lan.rBase) / 7.5);
                              return (
                                <g key={gIdx} stroke={ativo ? '#0b443b' : bloqueado ? '#4c0519' : '#1f1829'} strokeWidth="0.7" strokeOpacity="0.62">
                                  <line x1={-lan.meiaLargOmbro} y1={yy} x2={lan.meiaLargOmbro} y2={yy - 32} />
                                  <line x1={lan.meiaLargOmbro} y1={yy} x2={-lan.meiaLargOmbro} y2={yy - 32} />
                                </g>
                              );
                            })}

                            <g
                              style={{
                                opacity: opacSilhueta,
                                transition: 'opacity 380ms ease',
                              }}
                            >
                              <SilhuetaVitral
                                papel={lan.papelSilhueta}
                                yCentro={yCentroSilhueta}
                                anguloRotacao={-lan.anguloGraus}
                                escala={escalaSilhueta}
                                corAro={corAroSilhueta}
                              />
                            </g>

                            {(bloqueado || (alertaProjeto && idx % 2 === 0)) && (
                              <g stroke="#e11d48" strokeWidth="1.25" fill="none" className="v-catedral-crimson">
                                <path
                                  d={construirVeiaRachadura(
                                    -lan.meiaLargOmbro * 0.85,
                                    -lan.rBase - 30,
                                    lan.meiaLargOmbro * 0.65,
                                    -lan.rTopo + 64,
                                    idx + 11,
                                  )}
                                />
                                <path
                                  d={construirVeiaRachadura(
                                    lan.meiaLargOmbro * 0.72,
                                    -lan.rBase - 78,
                                    -lan.meiaLargOmbro * 0.45,
                                    -lan.rTopo + 108,
                                    idx + 17,
                                  )}
                                />
                              </g>
                            )}
                          </g>

                          <circle
                            cx="0"
                            cy={-lan.rTopo + 38}
                            r={clamp(lan.meiaLargOmbro * 0.24, 9, 15)}
                            fill={ativo ? '#2dd4bf' : bloqueado ? '#e11d48' : '#120d1b'}
                            fillOpacity={ativo || bloqueado ? 0.68 : 0.85}
                            stroke={corChumbo}
                            strokeWidth="1.15"
                          />
                          <circle
                            cx="0"
                            cy={-lan.rTopo + 38}
                            r={clamp(lan.meiaLargOmbro * 0.09, 3.5, 6)}
                            fill={ativo ? '#ecfdf5' : bloqueado ? '#fecdd3' : '#7d5f24'}
                            fillOpacity={ativo || bloqueado ? 0.92 : 0.45}
                          />

                          <path d={dLanceta} fill="transparent" />
                        </g>

                        {lan.subagentes.map((sub, sIdx) => {
                          const totalS = lan.subagentes.length;
                          const spread = Math.min(0.42, totalS * 0.075);
                          const offset = totalS <= 1 ? 0 : (sIdx / (totalS - 1) - 0.5) * spread * 2;
                          const ang = lan.anguloRad + offset;
                          const dist = lan.rTopo + 24 + (sIdx % 2) * 14;
                          const sx = Math.cos(ang) * dist;
                          const sy = Math.sin(ang) * dist;
                          const rot = (ang * 180) / Math.PI + 90;
                          const subRun = sub.estado === 'RUNNING';
                          return (
                            <g
                              key={sub.conversationId}
                              transform={`translate(${sx.toFixed(1)} ${sy.toFixed(1)}) rotate(${rot.toFixed(1)})`}
                              className="cursor-pointer"
                              onMouseEnter={() =>
                                setSussurro({
                                  nome: sub.nome,
                                  estado: subRun ? 'em curso' : 'eco',
                                  tom: subRun ? 'eter' : 'ouro',
                                })
                              }
                              onMouseLeave={() => setSussurro(null)}
                            >
                              <polygon
                                points="0,-9 5,5 -5,5"
                                fill={subRun ? '#34d399' : '#c9a24b'}
                                fillOpacity={subRun ? 0.92 : 0.52}
                                stroke={subRun ? '#2dd4bf' : '#7d5f24'}
                                strokeWidth="0.8"
                                className={subRun ? 'v-catedral-breathe' : ''}
                              />
                            </g>
                          );
                        })}

                        {lan.workersAtivos.map((wk, wIdx) => {
                          const totalW = lan.workersAtivos.length;
                          const spread = Math.min(0.36, totalW * 0.065);
                          const offset = totalW <= 1 ? 0 : (wIdx / (totalW - 1) - 0.5) * spread * 2;
                          const ang = lan.anguloRad + offset;
                          const dist = lan.rTopo + 48 + (wIdx % 2) * 10;
                          const wx = Math.cos(ang) * dist;
                          const wy = Math.sin(ang) * dist;
                          const rot = (ang * 180) / Math.PI + 90;
                          return (
                            <g
                              key={wk.id}
                              transform={`translate(${wx.toFixed(1)} ${wy.toFixed(1)}) rotate(${rot.toFixed(1)})`}
                              className="cursor-pointer"
                              onMouseEnter={() => setSussurro({ nome: wk.papel, estado: 'em curso', tom: 'eter' })}
                              onMouseLeave={() => setSussurro(null)}
                            >
                              <polygon
                                points="0,-6 2.8,4 -2.8,4"
                                fill="#2dd4bf"
                                fillOpacity="0.92"
                                className="v-catedral-breathe"
                              />
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}

                  {dadosIndividual.orqSubagentes.map((sub, sIdx) => {
                    const ang = -Math.PI / 2 + (sIdx * Math.PI * 2) / Math.max(1, dadosIndividual.orqSubagentes.length);
                    const dist = 126;
                    const subRun = sub.estado === 'RUNNING';
                    return (
                      <g
                        key={sub.conversationId}
                        transform={`translate(${(Math.cos(ang) * dist).toFixed(1)} ${(Math.sin(ang) * dist).toFixed(1)}) rotate(${((ang * 180) / Math.PI + 90).toFixed(1)})`}
                        className="cursor-pointer"
                        onMouseEnter={() =>
                          setSussurro({
                            nome: sub.nome,
                            estado: subRun ? 'em curso' : 'eco',
                            tom: subRun ? 'eter' : 'ouro',
                          })
                        }
                        onMouseLeave={() => setSussurro(null)}
                      >
                        <polygon
                          points="0,-7.5 4.2,4.5 -4.2,4.5"
                          fill={subRun ? '#34d399' : '#c9a24b'}
                          fillOpacity={subRun ? 0.9 : 0.48}
                        />
                      </g>
                    );
                  })}

                  {dadosIndividual.orqWorkers.map((wk, wIdx) => {
                    const ang = Math.PI / 2 + (wIdx * Math.PI * 2) / Math.max(1, dadosIndividual.orqWorkers.length);
                    const dist = 136;
                    return (
                      <g
                        key={wk.id}
                        transform={`translate(${(Math.cos(ang) * dist).toFixed(1)} ${(Math.sin(ang) * dist).toFixed(1)}) rotate(${((ang * 180) / Math.PI + 90).toFixed(1)})`}
                        className="cursor-pointer"
                        onMouseEnter={() => setSussurro({ nome: wk.papel, estado: 'em curso', tom: 'eter' })}
                        onMouseLeave={() => setSussurro(null)}
                      >
                        <polygon points="0,-5 2.5,3.5 -2.5,3.5" fill="#2dd4bf" fillOpacity="0.9" />
                      </g>
                    );
                  })}

                  <OculusArcano
                    raio={102}
                    emAlerta={
                      Boolean(projetoFoco && projetoFoco.pendentesApr > 0) ||
                      dadosIndividual.orq?.estado === 'BLOCKED'
                    }
                    ativo={dadosIndividual.orq?.estado === 'RUNNING' || emAtividadeVisual}
                    ids={ids}
                    onHover={() =>
                      setSussurro({
                        nome: dadosIndividual.orq?.nome ?? projetoFoco?.nome ?? 'Oculus',
                        estado:
                          dadosIndividual.orq?.estado === 'BLOCKED'
                            ? 'fendido'
                            : dadosIndividual.orq?.estado === 'RUNNING'
                              ? 'em curso'
                              : 'vigília',
                        tom:
                          dadosIndividual.orq?.estado === 'BLOCKED' ||
                          Boolean(projetoFoco && projetoFoco.pendentesApr > 0)
                            ? 'carmesim'
                            : dadosIndividual.orq?.estado === 'RUNNING'
                              ? 'eter'
                              : 'ouro',
                      })
                    }
                    onLeave={() => setSussurro(null)}
                  />
                </g>
              )}
            </svg>
          </div>
        </div>
      </div>

      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full opacity-[0.042] mix-blend-soft-light"
      >
        <defs>
          <filter id={ids.vidroFiltro}>
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.68"
              numOctaves="3"
              seed="11"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </defs>
        <rect width="100%" height="100%" filter={`url(#${ids.vidroFiltro})`} />
      </svg>

      {sussurro && (
        <div
          className="pointer-events-none fixed bottom-9 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-1 text-center transition-opacity duration-200"
          style={{
            textShadow: '0 2px 18px rgba(0, 0, 0, 0.95), 0 0 28px rgba(0, 0, 0, 0.9)',
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{
              backgroundColor:
                sussurro.tom === 'eter'
                  ? '#34d399'
                  : sussurro.tom === 'carmesim'
                    ? '#e11d48'
                    : sussurro.tom === 'cinza'
                      ? '#6b6575'
                      : '#c9a24b',
            }}
          />
          <span className="font-serif-vitral text-sm tracking-[0.22em] text-[#f3e7ce]/92">
            {sussurro.nome}
          </span>
          <span
            className="font-serif-vitral text-[11px] tracking-[0.26em] uppercase"
            style={{
              color:
                sussurro.tom === 'eter'
                  ? 'rgba(52, 211, 153, 0.85)'
                  : sussurro.tom === 'carmesim'
                    ? 'rgba(251, 113, 133, 0.9)'
                    : 'rgba(201, 162, 75, 0.78)',
            }}
          >
            {sussurro.estado}
          </span>
        </div>
      )}

      <div
        className={`fixed top-3 right-3 z-50 flex items-center gap-1.5 transition-opacity duration-300 focus-within:opacity-100 hover:opacity-100 ${
          controlesTouchVisiveis ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {nivel === 'individual' && (
          <button
            type="button"
            onClick={emergirParaMacro}
            aria-label="Voltar para a grande rosácea"
            title="Voltar para todos os projetos"
            className="vitral-focus w-8 h-8 rounded-full border border-[#c9a24b]/45 bg-[#0a0810]/70 text-[#e2c67e] hover:border-[#c9a24b] hover:bg-[#1a1324]/85 text-xs flex items-center justify-center"
          >
            ←
          </button>
        )}
        <button
          type="button"
          onClick={recentralizar}
          aria-label="Recentralizar rosácea"
          title="Recentralizar (0)"
          className="vitral-focus w-8 h-8 rounded-full border border-[#c9a24b]/45 bg-[#0a0810]/70 text-[#e2c67e] hover:border-[#c9a24b] hover:bg-[#1a1324]/85 text-xs flex items-center justify-center"
        >
          ⌖
        </button>
        <button
          type="button"
          onClick={aoSair}
          aria-label="Sair da Catedral Cósmica"
          title="Sair (Esc)"
          className="vitral-focus w-8 h-8 rounded-full border border-[#c9a24b]/45 bg-[#0a0810]/70 text-[#e2c67e] hover:border-[#e11d48]/80 hover:text-[#fda4af] hover:bg-[#2a0a14]/80 text-xs flex items-center justify-center"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
