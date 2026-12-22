import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { sincronizarObsidianApi } from '../api';
import type {
  ConfigCustomizacao,
  EstiloAuraProjeto,
  EstiloGrafoTorre,
  GeometriaSetorTodos,
  LayoutProjetosTodos,
} from '../customizacao';
import { CARD_W, HUB_W, calcularGeometriaTorre, type ResultadoGeometriaTorre } from '../layout-torre';
import { formatarTokensCurtos } from '../notificacoes';
import { contarSubagentesFiltrados, filtrarSubagentesTorre } from '../subagentes-filtro';
import type { NoEquipe, NoGrafoConhecimento, ProjetoTorreVivo, SubagenteConversa, SwarmEnxame, SwarmWorker } from '../types';
import { DespachoCoreModal } from './DespachoCoreModal';
import { GrafoFundoTorre, encontrarDocsRelacionadosAoNo, type FocoAgenteGrafo } from './GrafoFundoTorre';
import { PainelCoreModal } from './PainelCoreModal';

interface Props {
  projetosVivos: ProjetoTorreVivo[];
  projetoAtivoSlug: string | null;
  swarms: SwarmEnxame[];
  customizacao: ConfigCustomizacao;
  aoAlterarCustomizacao?: (parcial: Partial<ConfigCustomizacao>) => void;
  aoAbrirDocumento?: (slug: string, doc: NoGrafoConhecimento) => void;
  aoNotificar?: (msg: string) => void;
  aoAtualizar?: () => void;
  aoAbrirProjeto: (slug: string, focarNoId?: string) => void;
  aoVoltarTorreIndividual: () => void;
}

const ESTILOS_GRAFO_TODOS: Array<{ id: EstiloGrafoTorre; label: string }> = [
  { id: 'constelacao', label: 'Constelação' },
  { id: 'nebulosa', label: 'Nebulosa' },
  { id: 'blueprint', label: 'Blueprint' },
  { id: 'orbital', label: 'Orbital' },
  { id: 'oculto', label: 'Oculto' },
];

type FiltroTodos = 'todos' | 'running' | 'alertas';

const LAYOUTS_PROJETOS_OPCOES: Array<{ id: LayoutProjetosTodos; label: string }> = [
  { id: 'sistema-orbital', label: 'Sistema Orbital' },
  { id: 'galaxia-espiral', label: 'Espiral Galáctica' },
  { id: 'arco-estelar', label: 'Arco Estelar' },
  { id: 'constelacao-livre', label: 'Constelação Livre' },
  { id: 'lado-a-lado', label: 'Lado a Lado' },
  { id: 'empilhado', label: 'Empilhado' },
];

const GEOMETRIAS_SETOR_OPCOES: Array<{ id: GeometriaSetorTodos; label: string }> = [
  { id: 'orbital', label: 'Orbital' },
  { id: 'arco-organico', label: 'Arco Orgânico' },
  { id: 'colunas', label: 'Colunas' },
];

const ESTILOS_AURA_OPCOES: Array<{ id: EstiloAuraProjeto; label: string }> = [
  { id: 'nebulosa-suave', label: 'Nebulosa Suave' },
  { id: 'aneis-orbitais', label: 'Anéis Orbitais' },
  { id: 'aurora-dupla', label: 'Aurora Dupla' },
  { id: 'pulso-estelar', label: 'Pulso Estelar' },
  { id: 'nenhuma', label: 'Nenhuma' },
];

interface ArestaSetor {
  id: string;
  d: string;
  cor: string;
  op: number;
  largura: number;
  conexaoAtiva: boolean;
  precisaStreamSubtil: boolean;
  ehTemp: boolean;
}

function ehNoTemporario(no: NoEquipe): boolean {
  return no.tipo === 'temporario' || Boolean(no.temporario);
}

interface SetorCalculado {
  projeto: ProjetoTorreVivo;
  x: number;
  y: number;
  w: number;
  h: number;
  headerH: number;
  geo: ResultadoGeometriaTorre;
  orq: NoEquipe | undefined;
  laterais: NoEquipe[];
  swarmsPorNoId: Map<string, SwarmEnxame>;
  arestas: ArestaSetor[];
}

function montarCaminhoSvg(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  forma: ConfigCustomizacao['formaConexao'],
): string {
  if (forma === 'reta') return `M ${x1} ${y1} L ${x2} ${y2}`;
  if (forma === 'ortogonal') {
    const xm = (x1 + x2) / 2;
    return `M ${x1} ${y1} L ${xm} ${y1} L ${xm} ${y2} L ${x2} ${y2}`;
  }
  const dx = (x2 - x1) * 0.42;
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function classeDotWorker(estado: SwarmWorker['estado']): string {
  if (estado === 'working') return 'bg-v-ok v-pulse-dot';
  if (estado === 'waiting') return 'bg-v-accent';
  if (estado === 'stopped') return 'bg-v-dim';
  return 'bg-v-err';
}

function classeDotSubagente(estado: SubagenteConversa['estado']): string {
  if (estado === 'RUNNING') return 'bg-v-ok v-pulse-dot';
  if (estado === 'IDLE') return 'bg-[var(--v-temp)] opacity-80';
  return 'bg-v-dim';
}

function contarSubagentes(
  no: NoEquipe | undefined,
  filtro: ConfigCustomizacao['filtroSubagentesTorre'],
  agoraMs: number,
): { ativos: number; total: number; lista: SubagenteConversa[] } {
  return contarSubagentesFiltrados(no?.subagentes, filtro, agoraMs);
}

function formatarHoraCurta(iso?: string): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(11, 16) || '-';
  return dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function TorreTodosView({
  projetosVivos,
  projetoAtivoSlug,
  swarms,
  customizacao,
  aoAlterarCustomizacao,
  aoAbrirDocumento,
  aoNotificar,
  aoAtualizar,
  aoAbrirProjeto,
  aoVoltarTorreIndividual,
}: Props) {
  const [filtro, setFiltro] = useState<FiltroTodos>('todos');
  const layout = customizacao.layoutProjetosTodos;
  const geometriaSetor = customizacao.geometriaSetorTodos;
  const estiloAura = customizacao.estiloAuraProjeto;
  const widgets = customizacao.hudWidgets;
  const semMolduras = widgets.semMoldurasTodos;
  const formaNo = customizacao.formaNoTorre;
  const ehOrbe = formaNo === 'orbe';
  const ehAnel = formaNo === 'anel';
  const ehCircularCompacto = ehOrbe || ehAnel;
  const [menuFiltroAberto, setMenuFiltroAberto] = useState(false);
  const [menuLayoutAberto, setMenuLayoutAberto] = useState(false);
  const [menuGrafoAberto, setMenuGrafoAberto] = useState(false);
  const [inspetorAberto, setInspetorAberto] = useState(false);
  const [despachoCoreAberto, setDespachoCoreAberto] = useState(false);
  const [painelCoreAberto, setPainelCoreAberto] = useState(false);
  const [selecionado, setSelecionado] = useState<{ slug: string; noId: string } | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [setorAlvoZoom, setSetorAlvoZoom] = useState<{
    slug: string;
    nome: string;
    progressoPct: number;
  } | null>(null);
  const [zoom, setZoom] = useState(0.55);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 24, y: 56 });
  const [arrastando, setArrastando] = useState(false);
  const [paginaVisivel, setPaginaVisivel] = useState<boolean>(
    typeof document !== 'undefined' ? !document.hidden : true,
  );
  const [agoraSubMs, setAgoraSubMs] = useState<number>(() => Date.now());
  const [canvasDim, setCanvasDim] = useState<{ width: number; height: number }>({ width: 1200, height: 700 });

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ ativo: boolean; startX: number; startY: number; origX: number; origY: number }>({
    ativo: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const enquadrouRef = useRef(false);
  const montadoEmRef = useRef<number>(Date.now());
  const transicaoDisparadaRef = useRef<boolean>(false);

  const animarConexoes = customizacao.animacoes !== 'minimas';
  const baseOpacity =
    customizacao.opacidadeConexao === 'sutil'
      ? 0.25
      : customizacao.opacidadeConexao === 'forte'
        ? 0.85
        : 0.52;

  const classeFundo =
    customizacao.fundoEspaco === 'liso'
      ? 'vitral-space-plain'
      : customizacao.fundoEspaco === 'grade'
        ? 'vitral-space-grid'
        : customizacao.fundoEspaco === 'estelar'
          ? 'vitral-space-estelar'
          : customizacao.fundoEspaco === 'nebulosa'
            ? 'vitral-space-nebulosa'
            : 'vitral-space-bg';

  const filtroSubagentes = customizacao.filtroSubagentesTorre;
  const temSubagentesOciosos = useMemo(
    () =>
      projetosVivos.some(p =>
        p.nos.some(n => (n.subagentes ?? []).some(s => s.estado !== 'RUNNING' && s.estado !== 'KILLED')),
      ),
    [projetosVivos],
  );

  useEffect(() => {
    setAgoraSubMs(Date.now());
    if (!temSubagentesOciosos || filtroSubagentes === 'ativos') return;
    const id = setInterval(() => setAgoraSubMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [temSubagentesOciosos, filtroSubagentes]);

  const projetosFiltrados = useMemo(
    () =>
      projetosVivos.filter(p => {
        if (filtro === 'running') return p.runningCount > 0;
        if (filtro === 'alertas') {
          return (
            p.pendentesApr > 0 ||
            p.alertas.length > 0 ||
            p.nos.some(n => n.estado === 'BLOCKED' || n.syncRegras !== p.ultimaVersaoRegras)
          );
        }
        return true;
      }),
    [projetosVivos, filtro],
  );

  const constelacao = useMemo(() => {
    const HEADER_H = 62;
    const GAP_X = 100;
    const GAP_Y = 88;

    const prelim = projetosFiltrados.map(proj => {
      const orq = proj.nos.find(n => n.tipo === 'orquestrador') ?? proj.nos[0];
      const laterais = [
        ...proj.nos.filter(n => n.tipo === 'time'),
        ...proj.nos.filter(n => n.tipo === 'nucleo'),
        ...proj.nos.filter(ehNoTemporario),
      ];
      const swarmsPorNoId = new Map<string, SwarmEnxame>();

      for (const no of proj.nos) {
        const sw = swarms.find(
          s =>
            (no.swarmId && s.id === no.swarmId) ||
            (no.conversationId && s.id === no.conversationId) ||
            (!no.conversationId && s.projetoSlug === proj.slug && s.timeIdVinculado === no.id),
        );
        if (sw) swarmsPorNoId.set(no.id, sw);
      }

      const comSubsFiltrados = (n: NoEquipe): NoEquipe => ({
        ...n,
        subagentes: filtrarSubagentesTorre(n.subagentes, filtroSubagentes, agoraSubMs),
      });
      const orqGeo = orq ? comSubsFiltrados(orq) : undefined;
      const lateraisGeo = laterais.map(comSubsFiltrados);
      const geo = calcularGeometriaTorre({
        orq: orqGeo,
        times: lateraisGeo.filter(n => n.tipo === 'time'),
        nucleos: lateraisGeo.filter(n => n.tipo === 'nucleo'),
        temporarios: lateraisGeo.filter(ehNoTemporario),
        laterais: lateraisGeo,
        swarmsPorNoId,
        layoutHub:
          geometriaSetor === 'orbital'
            ? 'orbital'
            : geometriaSetor === 'arco-organico'
              ? 'arco-organico'
              : 'hub-lateral',
        modoSwarmTorre: 'colmeia',
        modoCardHub: 'hover-expand',
        espacamentoHub: 'compacto',
        compacto: true,
      });

      const arestas: ArestaSetor[] = [];
      if (customizacao.estiloConexao !== 'oculta') {
        for (const no of laterais) {
          const p = geo.posicoes.get(no.id);
          if (!p) continue;
          const ehTemp = ehNoTemporario(no);
          const d = montarCaminhoSvg(geo.hubPos.x, geo.hubPos.y, p.x, p.y, customizacao.formaConexao);
          const key = `${proj.slug}:${no.id}`;
          const hubKey = orq ? `${proj.slug}:${orq.id}` : '';
          const isRun = no.estado === 'RUNNING';
          const isSel = selecionado?.slug === proj.slug && selecionado.noId === no.id;
          const isHov = hoveredKey === key;
          const desync = !ehTemp && no.syncRegras !== proj.ultimaVersaoRegras;
          const alert = no.estado === 'BLOCKED' || desync;
          const swNo = swarmsPorNoId.get(no.id);
          const swNoAtivo = Boolean(swNo && swNo.workers.some(w => w.estado === 'working'));
          const conexaoAtiva = isRun || swNoAtivo;

          if (
            customizacao.estiloConexao === 'hover' &&
            !isHov &&
            !isSel &&
            !conexaoAtiva &&
            hoveredKey !== hubKey
          ) {
            continue;
          }

          const cor = alert
            ? 'var(--v-err)'
            : conexaoAtiva
              ? ehTemp
                ? 'var(--v-temp)'
                : 'var(--v-ok)'
              : ehTemp
                ? 'var(--v-temp-border)'
                : isSel || isHov
                  ? 'var(--v-gold)'
                  : 'var(--v-border)';
          const op =
            isSel || isHov || conexaoAtiva ? Math.min(1, baseOpacity + 0.35) : ehTemp ? Math.max(baseOpacity, 0.58) : baseOpacity;
          const largura = isSel || isHov ? 2.4 : conexaoAtiva ? 2.2 : ehTemp ? 1.6 : 1.4;
          const precisaStreamSubtil = !conexaoAtiva && (isSel || isHov || customizacao.estiloConexao === 'pulso');

          arestas.push({
            id: no.id,
            d,
            cor,
            op,
            largura,
            conexaoAtiva,
            precisaStreamSubtil,
            ehTemp,
          });
        }
      }

      return {
        projeto: proj,
        w: geo.mundoW,
        h: geo.mundoH + HEADER_H,
        headerH: HEADER_H,
        geo,
        orq,
        laterais,
        swarmsPorNoId,
        arestas,
      };
    });

    const setores: SetorCalculado[] = [];
    let mundoW = 1280;
    let mundoH = 820;
    let orbitaInfo: { cx: number; cy: number; rx: number; ry: number } | null = null;

    if (prelim.length === 0) {
      return { setores, mundoW, mundoH, orbitaInfo };
    }

    const separarENormalizar = (
      itens: SetorCalculado[],
      fixarIdx: number | null,
      padMundo: number,
      margem: number,
    ): { shiftX: number; shiftY: number; w: number; h: number } => {
      for (let iter = 0; iter < 25; iter += 1) {
        let moveu = false;
        for (let i = 0; i < itens.length; i += 1) {
          for (let j = i + 1; j < itens.length; j += 1) {
            const a = itens[i];
            const b = itens[j];
            const cax = a.x + a.w / 2;
            const cay = a.y + a.h / 2;
            const cbx = b.x + b.w / 2;
            const cby = b.y + b.h / 2;
            const reqX = (a.w + b.w) / 2 + margem;
            const reqY = (a.h + b.h) / 2 + margem;
            const dx = cbx - cax;
            const dy = cby - cay;
            const ovX = reqX - Math.abs(dx);
            const ovY = reqY - Math.abs(dy);
            if (ovX > 0 && ovY > 0) {
              moveu = true;
              const fixA = fixarIdx === i;
              const fixB = fixarIdx === j;
              if (ovX < ovY) {
                const s = dx >= 0 ? 1 : -1;
                if (fixA) {
                  b.x += s * ovX;
                } else if (fixB) {
                  a.x -= s * ovX;
                } else {
                  a.x -= (s * ovX) / 2;
                  b.x += (s * ovX) / 2;
                }
              } else {
                const s = dy >= 0 ? 1 : -1;
                if (fixA) {
                  b.y += s * ovY;
                } else if (fixB) {
                  a.y -= s * ovY;
                } else {
                  a.y -= (s * ovY) / 2;
                  b.y += (s * ovY) / 2;
                }
              }
            }
          }
        }
        if (!moveu) break;
      }

      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const s of itens) {
        minX = Math.min(minX, s.x);
        maxX = Math.max(maxX, s.x + s.w);
        minY = Math.min(minY, s.y);
        maxY = Math.max(maxY, s.y + s.h);
      }
      const shiftX = padMundo - minX;
      const shiftY = padMundo - minY;
      for (const s of itens) {
        s.x += shiftX;
        s.y += shiftY;
      }
      return {
        shiftX,
        shiftY,
        w: Math.max(1280, Math.ceil(maxX - minX + padMundo * 2)),
        h: Math.max(820, Math.ceil(maxY - minY + padMundo * 2)),
      };
    };

    const coreSetor = prelim.find(s => s.projeto.ehCore) ?? prelim[0];
    const usarCoreCentral = prelim.length > 1;

    if (layout === 'sistema-orbital' && usarCoreCentral) {
      const satelites = prelim.filter(s => s !== coreSetor);
      const n = satelites.length;
      const coreR = Math.hypot(coreSetor.w, coreSetor.h) * 0.5;
      const maxSatR = Math.max(...satelites.map(s => Math.hypot(s.w, s.h) * 0.44));
      const perimMin = (satelites.reduce((a, s) => a + Math.max(s.w, s.h), 0) + 150 * n) / (Math.PI * 2);
      const rx = Math.max(coreR + maxSatR * 0.68 + 180, perimMin * 1.18);
      const ry = Math.max(coreR * 0.78 + maxSatR * 0.62 + 160, perimMin * 0.88);
      const offsetAng = n === 3 ? Math.PI : 0;

      const corePlaced: SetorCalculado = {
        ...coreSetor,
        x: -coreSetor.w / 2,
        y: -coreSetor.h / 2,
      };
      setores.push(corePlaced);
      satelites.forEach((sat, idx) => {
        const ang = -Math.PI / 2 + (idx / Math.max(1, n)) * Math.PI * 2 + offsetAng;
        setores.push({
          ...sat,
          x: Math.cos(ang) * rx - sat.w / 2,
          y: Math.sin(ang) * ry - sat.h / 2,
        });
      });

      const norm = separarENormalizar(setores, 0, 160, 130);
      mundoW = norm.w;
      mundoH = norm.h;
      orbitaInfo = {
        cx: corePlaced.x + corePlaced.geo.hubPos.x,
        cy: corePlaced.y + corePlaced.headerH + corePlaced.geo.hubPos.y,
        rx,
        ry,
      };
    } else if (layout === 'galaxia-espiral' && usarCoreCentral) {
      const satelites = prelim.filter(s => s !== coreSetor);
      const coreR = Math.hypot(coreSetor.w, coreSetor.h) * 0.52;
      const rBase = coreR + Math.max(...satelites.map(s => Math.hypot(s.w, s.h) * 0.44)) + 160;
      setores.push({
        ...coreSetor,
        x: -coreSetor.w / 2,
        y: -coreSetor.h / 2,
      });
      satelites.forEach((sat, idx) => {
        const ang = idx * 1.95 - 0.55;
        const r = rBase + idx * 170;
        setores.push({
          ...sat,
          x: Math.cos(ang) * r - sat.w / 2,
          y: Math.sin(ang) * r * 0.82 - sat.h / 2,
        });
      });
      const norm = separarENormalizar(setores, 0, 160, 130);
      mundoW = norm.w;
      mundoH = norm.h;
    } else if (layout === 'arco-estelar' && usarCoreCentral) {
      const satelites = prelim.filter(s => s !== coreSetor);
      const n = satelites.length;
      const totalSatW = satelites.reduce((acc, s) => acc + s.w, 0) + 140 * Math.max(0, n - 1);
      setores.push({
        ...coreSetor,
        x: -coreSetor.w / 2,
        y: -coreSetor.h / 2,
      });
      const baseArcY = coreSetor.h / 2 + 190;
      let xCur = -totalSatW / 2;
      satelites.forEach((sat, idx) => {
        const arcoY = Math.sin(((idx + 0.5) / Math.max(1, n)) * Math.PI) * 165;
        setores.push({
          ...sat,
          x: xCur,
          y: baseArcY + arcoY,
        });
        xCur += sat.w + 140;
      });
      const norm = separarENormalizar(setores, 0, 160, 110);
      mundoW = norm.w;
      mundoH = norm.h;
    } else if (layout === 'constelacao-livre' && usarCoreCentral) {
      const satelites = prelim.filter(s => s !== coreSetor);
      setores.push({
        ...coreSetor,
        x: -coreSetor.w / 2,
        y: -coreSetor.h / 2,
      });
      const distBase = Math.hypot(coreSetor.w, coreSetor.h) * 0.55 + 420;
      satelites.forEach((sat, idx) => {
        const ang = idx * 2.3999632 + 0.35;
        const raioVar = distBase + (idx % 2 === 0 ? -90 : 140) + Math.sin(idx * 1.7) * 110;
        const jitterX = Math.cos(idx * 3.1) * 90;
        const jitterY = Math.sin(idx * 2.3) * 80;
        setores.push({
          ...sat,
          x: Math.cos(ang) * raioVar + jitterX - sat.w / 2,
          y: Math.sin(ang) * raioVar * 0.8 + jitterY - sat.h / 2,
        });
      });
      const norm = separarENormalizar(setores, 0, 160, 130);
      mundoW = norm.w;
      mundoH = norm.h;
    } else if (layout === 'empilhado' || prelim.length === 1) {
      const maxW = Math.max(...prelim.map(s => s.w));
      let yCur = 160;
      for (const s of prelim) {
        const x = 160 + (maxW - s.w) / 2;
        setores.push({ ...s, x, y: yCur });
        yCur += s.h + GAP_Y;
      }
      mundoW = Math.max(1280, Math.ceil(maxW + 320));
      mundoH = Math.max(820, Math.ceil(yCur - GAP_Y + 160));
    } else {
      const cols = 2;
      const colMaxW = [0, 0];
      prelim.forEach((s, idx) => {
        const c = idx % cols;
        colMaxW[c] = Math.max(colMaxW[c], s.w);
      });
      const totalRowW = colMaxW[0] + GAP_X + colMaxW[1];
      let yCur = 160;
      for (let i = 0; i < prelim.length; i += cols) {
        const s0 = prelim[i];
        const s1 = prelim[i + 1];
        const rowH = Math.max(s0.h, s1?.h ?? 0);
        const x0 = 160 + (colMaxW[0] - s0.w) / 2;
        setores.push({ ...s0, x: x0, y: yCur + (rowH - s0.h) / 2 });
        if (s1) {
          const x1 = 160 + colMaxW[0] + GAP_X + (colMaxW[1] - s1.w) / 2;
          setores.push({ ...s1, x: x1, y: yCur + (rowH - s1.h) / 2 });
        }
        yCur += rowH + GAP_Y;
      }
      mundoW = Math.max(1280, Math.ceil(totalRowW + 320));
      mundoH = Math.max(820, Math.ceil(yCur - GAP_Y + 160));
    }

    return { setores, mundoW, mundoH, orbitaInfo };
  }, [
    projetosFiltrados,
    swarms,
    projetoAtivoSlug,
    layout,
    geometriaSetor,
    semMolduras,
    customizacao.estiloConexao,
    customizacao.formaConexao,
    filtroSubagentes,
    agoraSubMs,
    selecionado,
    hoveredKey,
    baseOpacity,
  ]);

  const { setores, mundoW, mundoH, orbitaInfo } = constelacao;

  const enquadrarEspaco = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const padX = 48;
    const padY = 104;
    const zx = (rect.width - padX) / mundoW;
    const zy = (rect.height - padY) / mundoH;
    const z = Math.max(0.22, Math.min(1.05, Math.min(zx, zy)));
    setZoom(z);
    setPan({
      x: (rect.width - mundoW * z) / 2,
      y: (rect.height - mundoH * z) / 2 + 24,
    });
  }, [mundoW, mundoH]);

  const focarPonto = useCallback((xMundo: number, yMundo: number, novoZoom = 0.85) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const z = Math.max(0.22, Math.min(1.8, novoZoom));
    setZoom(z);
    setPan({
      x: rect.width / 2 - xMundo * z,
      y: rect.height / 2 - yMundo * z,
    });
  }, []);

  const focarSetor = useCallback(
    (s: SetorCalculado) => {
      const el = canvasRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const zx = (rect.width - 72) / s.w;
      const zy = (rect.height - 120) / s.h;
      const z = Math.max(0.32, Math.min(1.02, Math.min(zx, zy)));
      focarPonto(s.x + s.w / 2, s.y + s.h / 2, z);
    },
    [focarPonto],
  );

  const ajustarZoomCentro = useCallback(
    (delta: number) => {
      const el = canvasRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      aplicarZoomEm(rect.width / 2, rect.height / 2, delta);
    },
    [zoom, pan, setores, aoAbrirProjeto],
  );

  function localizarSetorPorPontoMundo(wx: number, wy: number): SetorCalculado | undefined {
    return setores.find(
      s => wx >= s.x - 48 && wx <= s.x + s.w + 48 && wy >= s.y - 48 && wy <= s.y + s.h + 48,
    );
  }

  function aplicarZoomEm(anchorX: number, anchorY: number, delta: number) {
    const LIMIAR_AVISO_ENTRAR = 0.74;
    const LIMIAR_ENTRAR = 0.96;
    const prox = Math.max(0.22, Math.min(1.8, zoom + delta));

    if (delta > 0) {
      const wx = (anchorX - pan.x) / zoom;
      const wy = (anchorY - pan.y) / zoom;
      const alvo = localizarSetorPorPontoMundo(wx, wy);
      if (alvo && prox >= LIMIAR_AVISO_ENTRAR) {
        const progressoPct = Math.max(
          0,
          Math.min(100, Math.round(((prox - LIMIAR_AVISO_ENTRAR) / (LIMIAR_ENTRAR - LIMIAR_AVISO_ENTRAR)) * 100)),
        );
        setSetorAlvoZoom({ slug: alvo.projeto.slug, nome: alvo.projeto.nome, progressoPct });
        if (prox >= LIMIAR_ENTRAR && Date.now() - montadoEmRef.current > 650 && !transicaoDisparadaRef.current) {
          transicaoDisparadaRef.current = true;
          setSetorAlvoZoom(null);
          aoAbrirProjeto(alvo.projeto.slug);
          return;
        }
      } else {
        setSetorAlvoZoom(null);
      }
    } else if (prox < LIMIAR_AVISO_ENTRAR) {
      setSetorAlvoZoom(null);
    }

    const fator = prox / zoom;
    setPan({
      x: anchorX - (anchorX - pan.x) * fator,
      y: anchorY - (anchorY - pan.y) * fator,
    });
    setZoom(prox);
  }

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setCanvasDim({ width: rect.width, height: rect.height });
      }
      if (!enquadrouRef.current) {
        enquadrouRef.current = true;
        enquadrarEspaco();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [enquadrarEspaco]);

  useEffect(() => {
    enquadrarEspaco();
  }, [layout, filtro, setores.length, enquadrarEspaco]);

  useEffect(() => {
    const onVis = () => setPaginaVisivel(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuFiltroAberto(false);
        setMenuLayoutAberto(false);
        setMenuGrafoAberto(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '0' && !e.altKey) enquadrarEspaco();
      else if (e.key === '+' || e.key === '=') ajustarZoomCentro(0.1);
      else if (e.key === '-') ajustarZoomCentro(-0.1);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest('[data-torre-popover="true"]')) {
        setMenuFiltroAberto(false);
        setMenuLayoutAberto(false);
        setMenuGrafoAberto(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [enquadrarEspaco, ajustarZoomCentro]);

  function aoRodaMouse(e: ReactWheelEvent<HTMLDivElement>) {
    e.preventDefault();
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const delta = e.deltaY < 0 ? 0.09 : -0.09;
    aplicarZoomEm(e.clientX - rect.left, e.clientY - rect.top, delta);
  }

  function iniciarArrasto(e: ReactPointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button, [data-vitral-node="true"], [data-torre-popover="true"]')) return;
    dragRef.current = {
      ativo: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    setArrastando(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function moverArrasto(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current.ativo) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  }

  function encerrarArrasto(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current.ativo) return;
    dragRef.current.ativo = false;
    setArrastando(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
    }
  }

  const totalNos = projetosVivos.reduce((acc, p) => acc + p.nos.length, 0);
  const totalRunning = projetosVivos.reduce((acc, p) => acc + p.runningCount, 0);
  const totalOrdens = projetosVivos.reduce((acc, p) => acc + p.ordensAtivas, 0);
  const totalApr = projetosVivos.reduce((acc, p) => acc + p.pendentesApr, 0);
  const ativoProjetoObj = projetosVivos.find(p => p.slug === projetoAtivoSlug);
  const coreProjetoVivo = useMemo(() => projetosVivos.find(p => p.ehCore) ?? null, [projetosVivos]);
  const satelitesProjetosVivos = useMemo(
    () => (coreProjetoVivo ? projetosVivos.filter(p => p.slug !== coreProjetoVivo.slug && !p.ehCore) : []),
    [projetosVivos, coreProjetoVivo],
  );

  const selecionadoProj = selecionado ? projetosVivos.find(p => p.slug === selecionado.slug) ?? null : null;
  const selecionadoNo = selecionadoProj ? selecionadoProj.nos.find(n => n.id === selecionado?.noId) ?? null : null;
  const selecionadoSwarm =
    selecionadoProj && selecionadoNo
      ? swarms.find(
          s =>
            (selecionadoNo.swarmId && s.id === selecionadoNo.swarmId) ||
            (selecionadoNo.conversationId && s.id === selecionadoNo.conversationId) ||
            (!selecionadoNo.conversationId &&
              s.projetoSlug === selecionadoProj.slug &&
              s.timeIdVinculado === selecionadoNo.id),
        )
      : undefined;

  const miniW = 168;
  const miniH = Math.round((mundoH / mundoW) * miniW);
  const viewX = Math.max(0, Math.min(mundoW, -pan.x / zoom));
  const viewY = Math.max(0, Math.min(mundoH, -pan.y / zoom));
  const viewW = Math.min(mundoW, canvasDim.width / zoom);
  const viewH = Math.min(mundoH, canvasDim.height / zoom);

  return (
    <section className="h-full w-full flex overflow-hidden relative">
      <div
        ref={canvasRef}
        onWheel={aoRodaMouse}
        onPointerDown={iniciarArrasto}
        onPointerMove={moverArrasto}
        onPointerUp={encerrarArrasto}
        onPointerCancel={encerrarArrasto}
        className={`flex-1 min-w-0 h-full relative overflow-hidden ${classeFundo} select-none ${
          arrastando ? 'cursor-grabbing' : 'cursor-grab'
        } ${!paginaVisivel || arrastando ? 'v-anim-paused' : ''}`}
      >
        <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
            {widgets.mostrarContadoresProjetos && (
              <div className="v-hud-island inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px]">
                <span className={`w-1.5 h-1.5 rounded-full ${totalRunning > 0 ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`} />
                <span className="font-mono-vitral text-v-accent">{totalRunning}/{totalNos}</span>
                <span className="text-v-muted">ativos</span>
                <span className="text-v-dim">·</span>
                <span className="font-mono-vitral text-v-ivory">{projetosVivos.length}</span>
                <span className="text-v-muted">projetos</span>
                <span className="text-v-dim">·</span>
                <span className="font-mono-vitral text-v-ivory">{totalOrdens}</span>
                <span className="text-v-muted">ORD</span>
                <span className="text-v-dim">·</span>
                <span className={`font-mono-vitral ${totalApr > 0 ? 'text-v-err' : 'text-v-dim'}`}>
                  {totalApr} APR
                </span>
              </div>
            )}
          </div>

          <div
            data-torre-popover="true"
            className="v-hud-island relative flex flex-wrap items-center gap-1 px-2 py-1 rounded-full pointer-events-auto"
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setMenuFiltroAberto(v => !v);
                  setMenuLayoutAberto(false);
                  setMenuGrafoAberto(false);
                }}
                className={`vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] transition-colors ${
                  filtro !== 'todos'
                    ? 'bg-v-elev text-v-accent border border-v-accent-dim'
                    : 'text-v-muted hover:text-v-ivory hover:bg-v-card/70'
                }`}
              >
                <span>
                  {filtro === 'todos' ? 'Filtro' : filtro === 'running' ? 'Filtro: Só RUNNING' : 'Filtro: Alertas/APR'}
                </span>
                <span className="text-[9px] text-v-dim">▾</span>
              </button>
              {menuFiltroAberto && (
                <div className="v-hud-island v-fade-slide absolute right-0 mt-2 w-48 rounded-2xl p-1.5 z-30 text-xs">
                  {(
                    [
                      ['todos', 'Todos os projetos'],
                      ['running', 'Só com RUNNING'],
                      ['alertas', 'Com Alertas / APR'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setFiltro(id);
                        setMenuFiltroAberto(false);
                      }}
                      className={`vitral-focus w-full text-left px-3 py-1.5 rounded-xl flex items-center justify-between ${
                        filtro === id ? 'bg-v-elev text-v-accent font-medium' : 'text-v-muted hover:bg-v-card'
                      }`}
                    >
                      <span>{label}</span>
                      {filtro === id && <span className="text-[10px]">●</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setMenuGrafoAberto(v => !v);
                  setMenuFiltroAberto(false);
                  setMenuLayoutAberto(false);
                }}
                className={`vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] transition-colors ${
                  customizacao.estiloGrafoTorre !== 'oculto'
                    ? 'bg-v-elev/90 text-v-accent'
                    : 'text-v-muted hover:text-v-ivory hover:bg-v-card/70'
                }`}
              >
                <span>
                  Grafo: {ESTILOS_GRAFO_TODOS.find(x => x.id === customizacao.estiloGrafoTorre)?.label ?? 'Constelação'}
                </span>
                <span className="text-[9px] text-v-dim">▾</span>
              </button>
              {menuGrafoAberto && (
                <div className="v-hud-island v-fade-slide absolute right-0 mt-2 w-52 rounded-2xl p-1.5 z-30 text-xs space-y-1">
                  {ESTILOS_GRAFO_TODOS.map(op => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => {
                        aoAlterarCustomizacao?.({ estiloGrafoTorre: op.id });
                        setMenuGrafoAberto(false);
                      }}
                      className={`vitral-focus w-full text-left px-3 py-1.5 rounded-xl flex items-center justify-between ${
                        customizacao.estiloGrafoTorre === op.id
                          ? 'bg-v-elev text-v-accent font-medium'
                          : 'text-v-muted hover:bg-v-card'
                      }`}
                    >
                      <span>{op.label}</span>
                      {customizacao.estiloGrafoTorre === op.id && <span className="text-[10px]">●</span>}
                    </button>
                  ))}
                  <div className="pt-1 border-t border-v-subtle">
                    <button
                      type="button"
                      onClick={async () => {
                        setMenuGrafoAberto(false);
                        try {
                          const res = await sincronizarObsidianApi(undefined, true);
                          const qtd = res.resultados?.filter(r => r.sincronizado).length ?? 0;
                          aoNotificar?.(`Obsidian sincronizado em ${qtd} projeto(s)`);
                          aoAtualizar?.();
                        } catch (e) {
                          aoNotificar?.(`Erro ao sincronizar Obsidian: ${e instanceof Error ? e.message : String(e)}`);
                        }
                      }}
                      className="vitral-focus w-full text-left px-3 py-1.5 rounded-xl text-v-accent hover:bg-v-card font-medium"
                    >
                      ↻ Sync Todos no Obsidian
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setMenuLayoutAberto(v => !v);
                  setMenuFiltroAberto(false);
                  setMenuGrafoAberto(false);
                }}
                className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-v-muted hover:text-v-ivory hover:bg-v-card/70 text-[11px] transition-colors"
              >
                <span>
                  {LAYOUTS_PROJETOS_OPCOES.find(l => l.id === layout)?.label ?? 'Sistema Orbital'}
                </span>
                <span className="text-[9px] text-v-dim">▾</span>
              </button>
              {menuLayoutAberto && (
                <div className="v-hud-island v-fade-slide absolute right-0 mt-2 w-60 rounded-2xl p-2 z-30 text-xs max-h-[75vh] overflow-y-auto vitral-scroll">
                  <div className="px-2 pb-1 text-[10px] uppercase tracking-wider text-v-dim">
                    Disposição dos projetos
                  </div>
                  {LAYOUTS_PROJETOS_OPCOES.map(op => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => {
                        aoAlterarCustomizacao?.({ layoutProjetosTodos: op.id });
                        setMenuLayoutAberto(false);
                      }}
                      className={`vitral-focus w-full text-left px-3 py-1.5 rounded-xl flex items-center justify-between ${
                        layout === op.id ? 'bg-v-elev text-v-accent font-medium' : 'text-v-muted hover:bg-v-card'
                      }`}
                    >
                      <span>{op.label}</span>
                      {layout === op.id && <span className="text-[10px]">●</span>}
                    </button>
                  ))}
                  <div className="my-1.5 border-t border-v-subtle" />
                  <div className="px-2 pb-1 text-[10px] uppercase tracking-wider text-v-dim">
                    Geometria dos nós
                  </div>
                  {GEOMETRIAS_SETOR_OPCOES.map(op => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => {
                        aoAlterarCustomizacao?.({ geometriaSetorTodos: op.id });
                        setMenuLayoutAberto(false);
                      }}
                      className={`vitral-focus w-full text-left px-3 py-1.5 rounded-xl flex items-center justify-between ${
                        geometriaSetor === op.id ? 'bg-v-elev text-v-accent font-medium' : 'text-v-muted hover:bg-v-card'
                      }`}
                    >
                      <span>{op.label}</span>
                      {geometriaSetor === op.id && <span className="text-[10px]">●</span>}
                    </button>
                  ))}
                  <div className="my-1.5 border-t border-v-subtle" />
                  <div className="px-2 pb-1 text-[10px] uppercase tracking-wider text-v-dim">
                    Aura / luz
                  </div>
                  {ESTILOS_AURA_OPCOES.map(op => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => {
                        aoAlterarCustomizacao?.({ estiloAuraProjeto: op.id });
                        setMenuLayoutAberto(false);
                      }}
                      className={`vitral-focus w-full text-left px-3 py-1.5 rounded-xl flex items-center justify-between ${
                        estiloAura === op.id ? 'bg-v-elev text-v-accent font-medium' : 'text-v-muted hover:bg-v-card'
                      }`}
                    >
                      <span>{op.label}</span>
                      {estiloAura === op.id && <span className="text-[10px]">●</span>}
                    </button>
                  ))}
                  <div className="my-1.5 border-t border-v-subtle" />
                  <button
                    type="button"
                    onClick={() => {
                      aoAlterarCustomizacao?.({
                        hudWidgets: { ...widgets, semMoldurasTodos: true },
                      });
                      setMenuLayoutAberto(false);
                    }}
                    className={`vitral-focus w-full text-left px-3 py-1.5 rounded-xl flex items-center justify-between ${
                      semMolduras ? 'bg-v-elev text-v-accent font-medium' : 'text-v-muted hover:bg-v-card'
                    }`}
                  >
                    <span>Constelação (sem molduras)</span>
                    {semMolduras && <span className="text-[10px]">●</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      aoAlterarCustomizacao?.({
                        hudWidgets: { ...widgets, semMoldurasTodos: false },
                      });
                      setMenuLayoutAberto(false);
                    }}
                    className={`vitral-focus w-full text-left px-3 py-1.5 rounded-xl flex items-center justify-between ${
                      !semMolduras ? 'bg-v-elev text-v-accent font-medium' : 'text-v-muted hover:bg-v-card'
                    }`}
                  >
                    <span>Setores (com molduras)</span>
                    {!semMolduras && <span className="text-[10px]">●</span>}
                  </button>
                </div>
              )}
            </div>

            {widgets.mostrarBotaoCore && coreProjetoVivo && (
              <>
                <span className="w-px h-4 bg-v-subtle mx-0.5" />
                <button
                  type="button"
                  onClick={() => setPainelCoreAberto(true)}
                  className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-v-elev/90 text-[11px] text-v-accent hover:bg-v-accent/15 font-medium transition-colors"
                >
                  <span>◆ Core</span>
                  {totalApr > 0 && (
                    <span className="font-mono-vitral text-[10px] px-1 rounded-full bg-v-crimson text-v-ivory">
                      {totalApr}
                    </span>
                  )}
                </button>
              </>
            )}

            {widgets.mostrarBotaoCore && coreProjetoVivo && satelitesProjetosVivos.length > 0 && (
              <button
                type="button"
                onClick={() => setDespachoCoreAberto(true)}
                className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-v-accent/60 bg-v-accent/15 text-[11px] text-v-accent hover:bg-v-accent/25 font-medium transition-colors"
              >
                <span>⚡ Despachar</span>
              </button>
            )}

            <button
              type="button"
              onClick={aoVoltarTorreIndividual}
              className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-v-card/80 text-[11px] text-v-ivory hover:text-v-accent transition-colors"
            >
              <span>Focar {ativoProjetoObj?.nome ?? 'projeto'}</span>
            </button>
          </div>
        </div>

        <div
          style={{
            width: `${mundoW}px`,
            height: `${mundoH}px`,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute top-0 left-0 will-change-transform"
        >
          {semMolduras && estiloAura !== 'nenhuma' && setores.length > 0 && (
            <svg
              width={mundoW}
              height={mundoH}
              viewBox={`0 0 ${mundoW} ${mundoH}`}
              overflow="visible"
              style={{ overflow: 'visible' }}
              className="absolute inset-0 pointer-events-none"
            >
              <defs>
                <radialGradient id="aura-core" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(226,186,93,0.22)" />
                  <stop offset="35%" stopColor="rgba(226,186,93,0.09)" />
                  <stop offset="68%" stopColor="rgba(226,186,93,0.022)" />
                  <stop offset="100%" stopColor="rgba(226,186,93,0)" />
                </radialGradient>
                <radialGradient id="aura-ok" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(74,222,128,0.19)" />
                  <stop offset="35%" stopColor="rgba(74,222,128,0.075)" />
                  <stop offset="68%" stopColor="rgba(74,222,128,0.018)" />
                  <stop offset="100%" stopColor="rgba(74,222,128,0)" />
                </radialGradient>
                <radialGradient id="aura-err" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(180,45,60,0.22)" />
                  <stop offset="35%" stopColor="rgba(180,45,60,0.08)" />
                  <stop offset="68%" stopColor="rgba(180,45,60,0.02)" />
                  <stop offset="100%" stopColor="rgba(180,45,60,0)" />
                </radialGradient>
                <radialGradient id="aura-idle" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(226,186,93,0.13)" />
                  <stop offset="35%" stopColor="rgba(226,186,93,0.05)" />
                  <stop offset="68%" stopColor="rgba(226,186,93,0.012)" />
                  <stop offset="100%" stopColor="rgba(226,186,93,0)" />
                </radialGradient>
                <radialGradient id="aura-cyan" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(56,189,248,0.16)" />
                  <stop offset="35%" stopColor="rgba(56,189,248,0.055)" />
                  <stop offset="68%" stopColor="rgba(56,189,248,0.014)" />
                  <stop offset="100%" stopColor="rgba(56,189,248,0)" />
                </radialGradient>
              </defs>

              {estiloAura === 'aneis-orbitais' && orbitaInfo && (
                <ellipse
                  cx={orbitaInfo.cx}
                  cy={orbitaInfo.cy}
                  rx={orbitaInfo.rx}
                  ry={orbitaInfo.ry}
                  fill="none"
                  stroke="var(--v-gold)"
                  strokeWidth={1.4}
                  strokeDasharray="6 14"
                  opacity={0.18}
                />
              )}

              {layout === 'galaxia-espiral' && setores.length > 1 && (() => {
                const coreSet = setores.find(s => s.projeto.ehCore) ?? setores[0];
                const ccx = coreSet.x + coreSet.geo.hubPos.x;
                const ccy = coreSet.y + coreSet.headerH + coreSet.geo.hubPos.y;
                return setores
                  .filter(s => s !== coreSet)
                  .map(sat => {
                    const sx = sat.x + sat.geo.hubPos.x;
                    const sy = sat.y + sat.headerH + sat.geo.hubPos.y;
                    const mx = (ccx + sx) / 2;
                    const my = (ccy + sy) / 2;
                    const dx = sx - ccx;
                    const dy = sy - ccy;
                    const len = Math.max(1, Math.hypot(dx, dy));
                    const nx = -dy / len;
                    const ny = dx / len;
                    const bend = Math.min(220, len * 0.24);
                    return (
                      <path
                        key={`esp-${sat.projeto.slug}`}
                        d={`M ${ccx} ${ccy} Q ${mx + nx * bend} ${my + ny * bend} ${sx} ${sy}`}
                        fill="none"
                        stroke="var(--v-gold)"
                        strokeWidth={2}
                        strokeDasharray="4 16"
                        opacity={0.13}
                      />
                    );
                  });
              })()}

              {setores.map(s => {
                const cx = s.x + s.geo.hubPos.x;
                const cy = s.y + s.headerH + s.geo.hubPos.y;
                const r = Math.max(s.geo.mundoW, s.geo.mundoH) * 0.62;
                const gradPrincipal =
                  s.projeto.pendentesApr > 0
                    ? 'url(#aura-err)'
                    : s.projeto.ehCore
                      ? 'url(#aura-core)'
                      : s.projeto.runningCount > 0
                        ? 'url(#aura-ok)'
                        : 'url(#aura-idle)';
                const corAnel =
                  s.projeto.pendentesApr > 0
                    ? 'var(--v-err)'
                    : s.projeto.ehCore
                      ? 'var(--v-gold)'
                      : s.projeto.runningCount > 0
                        ? 'var(--v-ok)'
                        : 'var(--v-gold)';

                if (estiloAura === 'aurora-dupla') {
                  return (
                    <g key={`aura-${s.projeto.slug}`}>
                      <circle cx={cx - r * 0.14} cy={cy - r * 0.08} r={r} fill={gradPrincipal} />
                      <circle
                        cx={cx + r * 0.18}
                        cy={cy + r * 0.12}
                        r={r * 0.86}
                        fill={s.projeto.runningCount > 0 ? 'url(#aura-cyan)' : 'url(#aura-ok)'}
                        opacity={0.78}
                      />
                    </g>
                  );
                }

                if (estiloAura === 'aneis-orbitais') {
                  return (
                    <g key={`aura-${s.projeto.slug}`}>
                      <circle cx={cx} cy={cy} r={r} fill={gradPrincipal} />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r * 0.56}
                        fill="none"
                        stroke={corAnel}
                        strokeWidth={1.3}
                        strokeDasharray="5 10"
                        opacity={0.22}
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r * 0.82}
                        fill="none"
                        stroke={corAnel}
                        strokeWidth={1.1}
                        strokeDasharray="3 14"
                        opacity={0.14}
                      />
                    </g>
                  );
                }

                if (estiloAura === 'pulso-estelar') {
                  return (
                    <g key={`aura-${s.projeto.slug}`}>
                      <circle cx={cx} cy={cy} r={r * 0.72} fill={gradPrincipal} />
                      {[0, 45, 90, 135, 180, 225, 270, 315].map(deg => {
                        const rad = (deg * Math.PI) / 180;
                        const r1 = r * 0.34;
                        const r2 = r * 0.66;
                        return (
                          <line
                            key={`ast-${s.projeto.slug}-${deg}`}
                            x1={cx + Math.cos(rad) * r1}
                            y1={cy + Math.sin(rad) * r1}
                            x2={cx + Math.cos(rad) * r2}
                            y2={cy + Math.sin(rad) * r2}
                            stroke={corAnel}
                            strokeWidth={1.2}
                            strokeLinecap="round"
                            opacity={0.18}
                          />
                        );
                      })}
                    </g>
                  );
                }

                return <circle key={`aura-${s.projeto.slug}`} cx={cx} cy={cy} r={r} fill={gradPrincipal} />;
              })}
            </svg>
          )}
          {setores.length > 1 && customizacao.estiloGrafoTorre !== 'oculto' && (() => {
            const core = setores.find(s => s.projeto.ehCore);
            if (!core) {
              return (
                <svg
                  width={mundoW}
                  height={mundoH}
                  viewBox={`0 0 ${mundoW} ${mundoH}`}
                  className="absolute inset-0 pointer-events-none"
                >
                  {setores.slice(0, -1).map((a, idx) => {
                    const b = setores[idx + 1];
                    const x1 = a.x + a.w / 2;
                    const y1 = a.y + a.h / 2;
                    const x2 = b.x + b.w / 2;
                    const y2 = b.y + b.h / 2;
                    return (
                      <g key={`inter-const-${a.projeto.slug}-${b.projeto.slug}`} opacity={0.28}>
                        <line
                          x1={x1}
                          y1={y1}
                          x2={x2}
                          y2={y2}
                          stroke={customizacao.estiloGrafoTorre === 'blueprint' ? 'var(--v-temp)' : 'var(--v-gold)'}
                          strokeWidth={1.2}
                          strokeDasharray={customizacao.estiloGrafoTorre === 'blueprint' ? '5 4' : '2 6'}
                        />
                      </g>
                    );
                  })}
                </svg>
              );
            }

            const corPadrao = customizacao.estiloGrafoTorre === 'blueprint' ? 'var(--v-temp)' : 'var(--v-gold)';

            if (semMolduras) {
              const coreHubX = core.x + core.geo.hubPos.x;
              const coreHubY = core.y + core.headerH + core.geo.hubPos.y;
              const sats = setores.filter(s => s !== core);
              const rInterno = Math.round(Math.max(core.w, core.h) * 0.42);
              const distancias = sats.map(sat =>
                Math.hypot(sat.x + sat.geo.hubPos.x - coreHubX, sat.y + sat.headerH + sat.geo.hubPos.y - coreHubY),
              );
              const rOrbita =
                distancias.length > 0
                  ? Math.round(distancias.reduce((a, b) => a + b, 0) / distancias.length)
                  : rInterno * 2;

              const conduitesEstrela = sats.map(sat => {
                const satAtivo = sat.projeto.runningCount > 0;
                const cor = satAtivo ? 'var(--v-ok)' : corPadrao;
                const satHubX = sat.x + sat.geo.hubPos.x;
                const satHubY = sat.y + sat.headerH + sat.geo.hubPos.y;
                const dx = satHubX - coreHubX;
                const dy = satHubY - coreHubY;
                const dist = Math.max(1, Math.hypot(dx, dy));
                const nx = -dy / dist;
                const ny = dx / dist;
                const curva = Math.min(180, dist * 0.16);
                const cx1 = coreHubX + dx * 0.3 + nx * curva;
                const cy1 = coreHubY + dy * 0.3 + ny * curva;
                const cx2 = satHubX - dx * 0.3 + nx * curva * 0.6;
                const cy2 = satHubY - dy * 0.3 + ny * curva * 0.6;
                const d = `M ${coreHubX} ${coreHubY} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${satHubX} ${satHubY}`;
                const t = 0.5;
                const u = 1 - t;
                const badgeX =
                  u * u * u * coreHubX + 3 * u * u * t * cx1 + 3 * u * t * t * cx2 + t * t * t * satHubX;
                const badgeY =
                  u * u * u * coreHubY + 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t * satHubY;
                const selo = satAtivo ? 'ATIVO' : sat.projeto.ultimaVersaoRegras || 'v1';
                return {
                  id: sat.projeto.slug,
                  d,
                  cor,
                  satAtivo,
                  satHubX,
                  satHubY,
                  badgeX,
                  badgeY,
                  selo,
                };
              });

              return (
                <>
                  <svg
                    width={mundoW}
                    height={mundoH}
                    viewBox={`0 0 ${mundoW} ${mundoH}`}
                    overflow="visible"
                    style={{ overflow: 'visible' }}
                    className="absolute inset-0 pointer-events-none"
                  >
                    {estiloAura === 'aneis-orbitais' && !orbitaInfo && (
                      <>
                        <circle
                          cx={coreHubX}
                          cy={coreHubY}
                          r={rInterno}
                          fill="none"
                          stroke={corPadrao}
                          strokeWidth={1.1}
                          strokeDasharray="3 10"
                          opacity={0.14}
                        />
                        <circle
                          cx={coreHubX}
                          cy={coreHubY}
                          r={rOrbita}
                          fill="none"
                          stroke={corPadrao}
                          strokeWidth={1.1}
                          strokeDasharray="3 10"
                          opacity={0.07}
                        />
                      </>
                    )}

                    {conduitesEstrela.map(c => (
                      <g key={`estrela-core-${core.projeto.slug}-${c.id}`}>
                        <path
                          d={c.d}
                          fill="none"
                          stroke={c.cor}
                          strokeWidth={9}
                          strokeOpacity={c.satAtivo ? 0.24 : 0.12}
                          strokeLinecap="round"
                        />
                        <path
                          d={c.d}
                          fill="none"
                          stroke={c.cor}
                          strokeWidth={c.satAtivo ? 2.8 : 1.9}
                          strokeOpacity={c.satAtivo ? 0.92 : 0.62}
                          strokeDasharray={customizacao.estiloGrafoTorre === 'blueprint' ? '7 5' : undefined}
                          strokeLinecap="round"
                        />
                        <circle
                          cx={c.satHubX}
                          cy={c.satHubY}
                          r={7}
                          fill="var(--v-surface)"
                          fillOpacity={0.6}
                          stroke={c.cor}
                          strokeWidth={1.8}
                        />
                        <g transform={`translate(${c.badgeX}, ${c.badgeY})`}>
                          <rect
                            x={-28}
                            y={-11}
                            width={56}
                            height={22}
                            rx={11}
                            fill="var(--v-surface)"
                            fillOpacity={0.94}
                            stroke={c.cor}
                            strokeOpacity={0.78}
                            strokeWidth={1.2}
                          />
                          <text
                            x={0}
                            y={4}
                            textAnchor="middle"
                            fill={c.cor}
                            fontSize={12}
                            fontFamily="monospace"
                            fontWeight="600"
                          >
                            {c.selo}
                          </text>
                        </g>
                      </g>
                    ))}

                    <g>
                      <circle
                        cx={coreHubX}
                        cy={coreHubY}
                        r={8}
                        fill="var(--v-surface)"
                        stroke={corPadrao}
                        strokeWidth={2}
                      />
                      <polygon
                        points={`${coreHubX},${coreHubY - 4.5} ${coreHubX + 4.5},${coreHubY} ${coreHubX},${coreHubY + 4.5} ${coreHubX - 4.5},${coreHubY}`}
                        fill={corPadrao}
                      />
                    </g>
                  </svg>

                  {animarConexoes && paginaVisivel && (
                    <div className="absolute inset-0 pointer-events-none" style={{ contain: 'layout style paint' }}>
                      {conduitesEstrela.map(c => (
                        <span
                          key={`estrela-orb-${core.projeto.slug}-${c.id}`}
                          className="v-edge-orb"
                          style={{
                            offsetPath: `path("${c.d}")`,
                            backgroundColor: '#ffffff',
                            border: `1.5px solid ${c.cor}`,
                            boxShadow: `0 0 9px 2px ${c.cor}`,
                            opacity: c.satAtivo ? 0.95 : 0.55,
                          }}
                        />
                      ))}
                    </div>
                  )}
                </>
              );
            }

            const ehEstrelaTopo = layout === 'arco-estelar';
            const busX = core.x + core.w / 2;
            const yCoreBase = core.y + core.h;
            const busY = yCoreBase + 54;

            const conduites = setores
              .filter(s => s !== core)
              .map(sat => {
                const satAtivo = sat.projeto.runningCount > 0;
                const cor = satAtivo ? 'var(--v-ok)' : corPadrao;
                const satX = sat.x + sat.w / 2;
                const satY = ehEstrelaTopo ? sat.y : sat.y + sat.h / 2;
                const x1 = busX;
                const y1 = ehEstrelaTopo ? busY : core.y + core.h / 2;
                const cx1 = x1;
                const cy1 = ehEstrelaTopo ? busY + 56 : (y1 + satY) / 2;
                const cx2 = satX;
                const cy2 = ehEstrelaTopo ? satY - 56 : (y1 + satY) / 2;
                const d = `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${satX} ${satY}`;
                const t = 0.68;
                const u = 1 - t;
                const badgeX =
                  u * u * u * x1 + 3 * u * u * t * cx1 + 3 * u * t * t * cx2 + t * t * t * satX;
                const badgeY =
                  u * u * u * y1 + 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t * satY;
                const selo = satAtivo ? 'ATIVO' : sat.projeto.ultimaVersaoRegras || 'v1';
                return {
                  id: sat.projeto.slug,
                  d,
                  cor,
                  satAtivo,
                  satX,
                  satY,
                  badgeX,
                  badgeY,
                  selo,
                };
              });

            return (
              <>
                <svg
                  width={mundoW}
                  height={mundoH}
                  viewBox={`0 0 ${mundoW} ${mundoH}`}
                  className="absolute inset-0 pointer-events-none"
                >
                  {ehEstrelaTopo && (
                    <g>
                      <line
                        x1={busX}
                        y1={yCoreBase}
                        x2={busX}
                        y2={busY}
                        stroke={corPadrao}
                        strokeWidth={10}
                        strokeOpacity={0.18}
                        strokeLinecap="round"
                      />
                      <line
                        x1={busX}
                        y1={yCoreBase}
                        x2={busX}
                        y2={busY}
                        stroke={corPadrao}
                        strokeWidth={3}
                        strokeOpacity={0.92}
                        strokeLinecap="round"
                      />
                    </g>
                  )}

                  {conduites.map(c => (
                    <g key={`inter-core-${core.projeto.slug}-${c.id}`}>
                      <path
                        d={c.d}
                        fill="none"
                        stroke={c.cor}
                        strokeWidth={8}
                        strokeOpacity={c.satAtivo ? 0.24 : 0.14}
                        strokeLinecap="round"
                      />
                      <path
                        d={c.d}
                        fill="none"
                        stroke={c.cor}
                        strokeWidth={c.satAtivo ? 3 : 2.2}
                        strokeOpacity={c.satAtivo ? 0.95 : 0.72}
                        strokeDasharray={customizacao.estiloGrafoTorre === 'blueprint' ? '7 5' : undefined}
                        strokeLinecap="round"
                      />
                      <circle
                        cx={c.satX}
                        cy={c.satY}
                        r={5.5}
                        fill="var(--v-surface)"
                        stroke={c.cor}
                        strokeWidth={2.2}
                      />
                      <g transform={`translate(${c.badgeX}, ${c.badgeY})`}>
                        <rect
                          x={-28}
                          y={-11}
                          width={56}
                          height={22}
                          rx={11}
                          fill="var(--v-surface)"
                          fillOpacity={0.95}
                          stroke={c.cor}
                          strokeOpacity={0.8}
                          strokeWidth={1.3}
                        />
                        <text
                          x={0}
                          y={4}
                          textAnchor="middle"
                          fill={c.cor}
                          fontSize={12}
                          fontFamily="monospace"
                          fontWeight="600"
                        >
                          {c.selo}
                        </text>
                      </g>
                    </g>
                  ))}

                  {ehEstrelaTopo && (
                    <g>
                      <circle
                        cx={busX}
                        cy={busY}
                        r={12}
                        fill="var(--v-surface)"
                        stroke={corPadrao}
                        strokeWidth={2.2}
                      />
                      <polygon
                        points={`${busX},${busY - 6} ${busX + 6},${busY} ${busX},${busY + 6} ${busX - 6},${busY}`}
                        fill={corPadrao}
                      />
                    </g>
                  )}
                </svg>

                {animarConexoes && paginaVisivel && (
                  <div className="absolute inset-0 pointer-events-none" style={{ contain: 'layout style paint' }}>
                    {conduites.map(c => (
                      <span
                        key={`inter-orb-${core.projeto.slug}-${c.id}`}
                        className="v-edge-orb"
                        style={{
                          offsetPath: `path("${c.d}")`,
                          backgroundColor: '#ffffff',
                          border: `1.5px solid ${c.cor}`,
                          boxShadow: `0 0 9px 2px ${c.cor}`,
                          opacity: c.satAtivo ? 0.95 : 0.55,
                        }}
                      />
                    ))}
                  </div>
                )}
              </>
            );
          })()}
          {setores.length === 0 ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="px-6 py-4 rounded-xl border border-v-subtle bg-v-surface/90 text-xs text-v-muted">
                Nenhum projeto corresponde ao filtro selecionado.
              </div>
            </div>
          ) : (
            setores.map(s => {
              const { projeto, geo, orq, laterais, swarmsPorNoId, arestas, headerH } = s;
              const ehAtivo = projeto.slug === projetoAtivoSlug;
              const subAtivosSetor = projeto.nos.reduce(
                (acc, n) => acc + contarSubagentes(n, filtroSubagentes, agoraSubMs).ativos,
                0,
              );
              const temStream =
                animarConexoes && arestas.some(a => a.conexaoAtiva || a.precisaStreamSubtil);
              const temOrbs = animarConexoes && arestas.some(a => a.conexaoAtiva);
              const docsSetor = projeto.grafoConhecimento ?? [];
              const docsDestacadosSetor = new Set<string>();
              for (const noExec of projeto.nos) {
                if (noExec.estado !== 'RUNNING') continue;
                for (const idDoc of encontrarDocsRelacionadosAoNo(docsSetor, noExec, [])) {
                  docsDestacadosSetor.add(idDoc);
                }
              }

              let focoSetorGrafo: FocoAgenteGrafo | null = null;
              const prefixoHover = `${projeto.slug}:`;
              const idAlvoSetor = hoveredKey?.startsWith(prefixoHover)
                ? hoveredKey.slice(prefixoHover.length)
                : selecionado?.slug === projeto.slug && inspetorAberto
                  ? selecionado.noId
                  : null;
              if (idAlvoSetor && docsSetor.length > 0) {
                const noAlvo = projeto.nos.find(n => n.id === idAlvoSetor);
                const posAlvo = noAlvo
                  ? geo.posicoes.get(noAlvo.id) ?? (noAlvo.id === orq?.id ? geo.hubPos : null)
                  : null;
                if (noAlvo && posAlvo) {
                  const idsFoco = encontrarDocsRelacionadosAoNo(docsSetor, noAlvo, []);
                  if (idsFoco.length > 0) {
                    focoSetorGrafo = {
                      x: posAlvo.x,
                      y: posAlvo.y,
                      cor:
                        noAlvo.estado === 'RUNNING'
                          ? 'var(--v-ok)'
                          : ehNoTemporario(noAlvo)
                            ? 'var(--v-temp)'
                            : 'var(--v-gold)',
                      docsIds: new Set(idsFoco),
                      nomeAgente: noAlvo.nome,
                    };
                  }
                }
              }

              return (
                <div
                  key={`setor-${projeto.slug}`}
                  style={{
                    left: `${s.x}px`,
                    top: `${s.y}px`,
                    width: `${s.w}px`,
                    height: `${s.h}px`,
                  }}
                  className={
                    semMolduras
                      ? 'absolute overflow-visible pointer-events-none'
                      : `absolute rounded-2xl overflow-hidden shadow-2xl transition-colors ${
                          projeto.pendentesApr > 0
                            ? 'border border-v-crimson bg-v-bg/70'
                            : projeto.ehCore
                              ? 'border-2 border-v-accent bg-v-bg/90 shadow-[0_0_52px_rgba(226,186,93,0.18)]'
                              : projeto.runningCount > 0
                                ? 'border border-v-ok/70 bg-v-bg/70'
                                : ehAtivo
                                  ? 'border border-v-accent-dim bg-v-bg/70'
                                  : 'border border-v-subtle bg-v-bg/55'
                        }`
                  }
                >

                  {semMolduras ? (
                    <div
                      style={{ height: `${headerH}px` }}
                      className="relative pointer-events-none"
                    >
                      <div
                        data-vitral-node="true"
                        onDoubleClick={() => focarSetor(s)}
                        style={{
                          left: `${geo.hubPos.x}px`,
                          top: '6px',
                          transform: 'translateX(-50%)',
                          maxWidth: `${s.w}px`,
                        }}
                        className={`pointer-events-auto absolute z-20 inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full border bg-v-surface/82 backdrop-blur-md shadow-xl cursor-default whitespace-nowrap ${
                          projeto.pendentesApr > 0
                            ? 'border-v-crimson'
                            : projeto.ehCore
                              ? 'border-v-accent'
                              : projeto.runningCount > 0
                                ? 'border-v-ok/70'
                                : ehAtivo
                                  ? 'border-v-accent-dim'
                                  : 'border-v-subtle'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            projeto.runningCount > 0
                              ? 'bg-v-ok v-pulse-dot'
                              : projeto.pendentesApr > 0
                                ? 'bg-v-err'
                                : 'bg-v-accent'
                          }`}
                        />
                        <span className="font-serif-vitral text-sm text-v-accent tracking-wider">
                          {projeto.nome}
                        </span>
                        {projeto.ehCore && (
                          <span className="font-mono-vitral text-[10px] px-1.5 py-0.5 rounded-full bg-v-accent/20 border border-v-accent text-v-accent font-semibold">
                            ◆ CORE
                          </span>
                        )}
                        <span className="font-mono-vitral text-[11px] text-v-muted">
                          <span className={projeto.runningCount > 0 ? 'text-v-ok' : 'text-v-ivory'}>
                            {projeto.runningCount}/{projeto.nos.length}
                          </span>
                          {subAtivosSetor > 0 && (
                            <span
                              title="Subagentes ativos e recentes"
                              className="ml-1.5 px-1.5 py-0.5 rounded-full border border-v-ok/50 bg-v-ok/10 text-[10px] text-v-ok"
                            >
                              +{subAtivosSetor} sub
                            </span>
                          )}
                          {' · '}
                          {projeto.ordensAtivas} ORD
                          {' · '}
                          <span className={projeto.pendentesApr > 0 ? 'text-v-err' : 'text-v-dim'}>
                            {projeto.pendentesApr} APR
                          </span>
                          {' · '}
                          {projeto.ultimaVersaoRegras}
                        </span>
                        {projeto.ehCore && (
                          <button
                            type="button"
                            onClick={() => setPainelCoreAberto(true)}
                            className="vitral-focus inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-v-accent-dim bg-v-elev hover:border-v-accent text-[11px] text-v-accent font-medium"
                          >
                            <span>◆ Painel Core</span>
                            {totalApr > 0 && (
                              <span className="font-mono-vitral text-[10px] px-1 rounded-full bg-v-crimson text-v-ivory">
                                {totalApr}
                              </span>
                            )}
                          </button>
                        )}
                        {projeto.ehCore && satelitesProjetosVivos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setDespachoCoreAberto(true)}
                            className="vitral-focus px-2 py-0.5 rounded-full border border-v-accent bg-v-accent/15 hover:bg-v-accent/25 text-[11px] text-v-accent font-medium"
                          >
                            ⚡ Despachar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => aoAbrirProjeto(projeto.slug)}
                          className="vitral-focus px-2 py-0.5 rounded-full border border-v-accent-dim bg-v-elev hover:border-v-accent text-[11px] text-v-accent font-medium"
                        >
                          Abrir →
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      data-vitral-node="true"
                      onDoubleClick={() => focarSetor(s)}
                      style={{ height: `${headerH}px` }}
                      className="px-5 border-b border-v-subtle bg-v-surface/85 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            projeto.runningCount > 0
                              ? 'bg-v-ok v-pulse-dot'
                              : projeto.pendentesApr > 0
                                ? 'bg-v-err'
                                : 'bg-v-accent'
                          }`}
                        />
                        <span className="font-serif-vitral text-base text-v-accent tracking-wider truncate">
                          {projeto.nome}
                        </span>
                        {projeto.ehCore && (
                          <>
                            <span className="font-mono-vitral text-[10px] px-1.5 py-0.5 rounded bg-v-accent/20 border border-v-accent text-v-accent font-semibold shrink-0">
                              ◆ CORE CENTRAL
                            </span>
                            {satelitesProjetosVivos.length > 0 && (
                              <span className="hidden md:inline font-mono-vitral text-[10px] px-1.5 py-0.5 rounded border border-v-accent-dim/50 bg-v-card text-v-muted shrink-0">
                                {satelitesProjetosVivos.length} satélites · isolamento ativo
                              </span>
                            )}
                          </>
                        )}
                        {ehAtivo && (
                          <span className="font-mono-vitral text-[10px] px-1.5 py-0.5 rounded bg-v-elev border border-v-accent-dim/60 text-v-accent shrink-0">
                            ATIVO
                          </span>
                        )}
                        <div className="hidden sm:flex items-center gap-1 min-w-0">
                          {projeto.stacks.slice(0, 3).map(st => (
                            <span
                              key={st}
                              className="font-mono-vitral text-[10px] px-1.5 py-0.5 rounded border border-v-subtle bg-v-card text-v-dim"
                            >
                              {st}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 text-xs">
                        <span className="font-mono-vitral text-[11px] text-v-muted">
                          <span className={projeto.runningCount > 0 ? 'text-v-ok' : 'text-v-ivory'}>
                            {projeto.runningCount}/{projeto.nos.length}
                          </span>{' '}
                          ativos
                          {subAtivosSetor > 0 && (
                            <span
                              title="Subagentes ativos e recentes"
                              className="ml-1.5 px-1.5 py-0.5 rounded-full border border-v-ok/50 bg-v-ok/10 text-[10px] text-v-ok"
                            >
                              +{subAtivosSetor} sub
                            </span>
                          )}
                          {projeto.nos.some(ehNoTemporario) && (
                            <>
                              {' · '}
                              <span style={{ color: 'var(--v-temp)' }}>
                                {projeto.nos.filter(ehNoTemporario).length} temp
                              </span>
                            </>
                          )}{' '}
                          · {projeto.ordensAtivas} ORD ·{' '}
                          <span className={projeto.pendentesApr > 0 ? 'text-v-err' : 'text-v-dim'}>
                            {projeto.pendentesApr} APR
                          </span>{' '}
                          · {projeto.ultimaVersaoRegras}
                        </span>
                        {projeto.ehCore && (
                          <button
                            type="button"
                            onClick={() => setPainelCoreAberto(true)}
                            className="vitral-focus inline-flex items-center gap-1 px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev hover:border-v-accent text-[11px] text-v-accent font-medium"
                          >
                            <span>◆ Painel Core</span>
                            {totalApr > 0 && (
                              <span className="font-mono-vitral text-[10px] px-1 rounded-full bg-v-crimson text-v-ivory">
                                {totalApr}
                              </span>
                            )}
                          </button>
                        )}
                        {projeto.ehCore && satelitesProjetosVivos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setDespachoCoreAberto(true)}
                            className="vitral-focus px-2.5 py-1 rounded border border-v-accent bg-v-accent/15 hover:bg-v-accent/25 text-[11px] text-v-accent font-medium"
                          >
                            ⚡ Despachar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => aoAbrirProjeto(projeto.slug)}
                          className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev hover:border-v-accent text-[11px] text-v-accent font-medium"
                        >
                          Abrir projeto →
                        </button>
                      </div>
                    </div>
                  )}

                  <div
                    className={semMolduras ? 'relative overflow-visible pointer-events-none' : 'relative'}
                    style={{ width: `${geo.mundoW}px`, height: `${geo.mundoH}px` }}
                  >
                    <GrafoFundoTorre
                      compacto
                      documentos={docsSetor}
                      largura={geo.mundoW}
                      altura={geo.mundoH}
                      centroX={geo.hubPos.x}
                      centroY={geo.hubPos.y}
                      estilo={customizacao.estiloGrafoTorre}
                      opacidade={customizacao.opacidadeGrafoTorre}
                      interativo={customizacao.grafoTorreInterativo}
                      docsDestacadosIds={docsDestacadosSetor}
                      focoAgente={focoSetorGrafo}
                      aoAbrirDocumento={doc => aoAbrirDocumento?.(projeto.slug, doc)}
                    />
                    <svg
                      width={geo.mundoW}
                      height={geo.mundoH}
                      viewBox={`0 0 ${geo.mundoW} ${geo.mundoH}`}
                      className="absolute inset-0 pointer-events-none"
                    >
                      {widgets.mostrarRotulosCanvas && geometriaSetor !== 'orbital' && (
                        <>
                          <text x={geo.hubTextoX.esq} y={36} textAnchor="middle" fill="var(--v-dim)" fontSize="12" letterSpacing="2">
                            TIMES ({projeto.nos.filter(n => n.tipo === 'time').length})
                          </text>
                          <text x={geo.hubTextoX.hub} y={36} textAnchor="middle" fill="var(--v-gold)" fontSize="13" letterSpacing="2.5">
                            HUB CENTRAL
                          </text>
                          {projeto.nos.some(n => n.tipo === 'nucleo') && (
                            <text x={geo.hubTextoX.dir} y={36} textAnchor="middle" fill="var(--v-dim)" fontSize="12" letterSpacing="2">
                              NÚCLEOS ({projeto.nos.filter(n => n.tipo === 'nucleo').length})
                            </text>
                          )}
                          {geo.tempTextoPos && (
                            <text
                              x={geo.tempTextoPos.x}
                              y={geo.tempTextoPos.y}
                              textAnchor="middle"
                              fill="var(--v-temp)"
                              fontSize="11"
                              letterSpacing="2"
                            >
                              SESSÕES TEMPORÁRIAS ({projeto.nos.filter(ehNoTemporario).length})
                            </text>
                          )}
                        </>
                      )}

                      {arestas.map(a => (
                        <g key={`base-${projeto.slug}-${a.id}`}>
                          {a.conexaoAtiva && (
                            <path
                              d={a.d}
                              fill="none"
                              stroke={a.cor}
                              strokeWidth={a.largura + 5}
                              strokeOpacity={0.14}
                              strokeLinecap="round"
                            />
                          )}
                          <path
                            d={a.d}
                            fill="none"
                            stroke={a.cor}
                            strokeWidth={a.largura}
                            strokeDasharray={a.ehTemp ? '6 5' : undefined}
                            strokeOpacity={animarConexoes && a.conexaoAtiva ? Math.max(0.28, a.op * 0.45) : a.op}
                          />
                        </g>
                      ))}
                    </svg>

                    {temStream && (
                      <svg
                        width={geo.mundoW}
                        height={geo.mundoH}
                        viewBox={`0 0 ${geo.mundoW} ${geo.mundoH}`}
                        shapeRendering="optimizeSpeed"
                        style={{ contain: 'strict' }}
                        className="absolute inset-0 pointer-events-none"
                      >
                        {arestas.map(a =>
                          a.conexaoAtiva ? (
                            <path
                              key={`flow-${projeto.slug}-${a.id}`}
                              d={a.d}
                              fill="none"
                              stroke={a.cor}
                              strokeWidth={a.largura + 0.9}
                              strokeOpacity={0.96}
                              className="v-edge-stream"
                            />
                          ) : a.precisaStreamSubtil ? (
                            <path
                              key={`sub-${projeto.slug}-${a.id}`}
                              d={a.d}
                              fill="none"
                              stroke={a.cor}
                              strokeWidth={a.largura + 0.5}
                              strokeOpacity={0.62}
                              className="v-edge-stream-subtle"
                            />
                          ) : null,
                        )}
                      </svg>
                    )}

                    {temOrbs && (
                      <div className="absolute inset-0 pointer-events-none" style={{ contain: 'layout style paint' }}>
                        {arestas.map(a =>
                          a.conexaoAtiva ? (
                            <span
                              key={`orb-${projeto.slug}-${a.id}`}
                              className="v-edge-orb"
                              style={{
                                offsetPath: `path("${a.d}")`,
                                backgroundColor: '#ffffff',
                                border: `1.5px solid ${a.cor}`,
                                boxShadow: `0 0 8px 2px ${a.cor}`,
                              }}
                            />
                          ) : null,
                        )}
                      </div>
                    )}

                    {orq &&
                      (() => {
                        const p = geo.posicoes.get(orq.id) ?? geo.hubPos;
                        const key = `${projeto.slug}:${orq.id}`;
                        const isRun = orq.estado === 'RUNNING';
                        const isSel = selecionado?.slug === projeto.slug && selecionado.noId === orq.id;
                        const expandido = hoveredKey === key || isSel;
                        const swHub = swarmsPorNoId.get(orq.id);
                        const { ativos: subHubAtivos, total: subHubTotal, lista: subsHub } = contarSubagentes(
                          orq,
                          filtroSubagentes,
                          agoraSubMs,
                        );
                        const modoCircularCompacto = ehCircularCompacto && !expandido;
                        const dimOrq = ehAnel ? 64 : 68;
                        return (
                          <div
                            key={key}
                            data-vitral-node="true"
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              setSelecionado({ slug: projeto.slug, noId: orq.id });
                              setInspetorAberto(true);
                            }}
                            onMouseEnter={() => setHoveredKey(key)}
                            onMouseLeave={() => setHoveredKey(null)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                setSelecionado({ slug: projeto.slug, noId: orq.id });
                                setInspetorAberto(true);
                              }
                            }}
                            style={{
                              width: modoCircularCompacto ? `${dimOrq}px` : `${HUB_W}px`,
                              height: modoCircularCompacto ? `${dimOrq}px` : undefined,
                              left: `${p.x}px`,
                              top: `${p.y}px`,
                              transform: 'translate(-50%, -50%)',
                            }}
                            className={`v-node-shell ${expandido ? 'v-node-expanded' : ''} ${subHubTotal > 0 ? 'v-node-has-sub' : ''} pointer-events-auto vitral-focus absolute border-2 cursor-pointer transition-all ${
                              modoCircularCompacto ? 'flex items-center justify-center p-0 overflow-visible' : 'rounded-xl p-4'
                            } ${
                              hoveredKey === key || isSel
                                ? 'bg-v-elev/95 border-v-accent z-30'
                                : ehAnel && !expandido
                                  ? isRun
                                    ? 'bg-transparent border-v-ok z-10'
                                    : 'bg-transparent border-v-accent z-10'
                                  : isRun
                                    ? 'bg-v-card/90 border-v-ok z-10'
                                    : 'bg-v-card/90 border-v-accent-dim z-10'
                            }`}
                          >
                            {modoCircularCompacto ? (
                              <>
                                {ehAnel ? (
                                  <span
                                    className={`w-8 h-8 rounded-full border flex items-center justify-center ${
                                      isRun ? 'border-v-ok/70' : 'border-v-accent/70'
                                    }`}
                                  >
                                    <span
                                      className={`w-2.5 h-2.5 rounded-full ${isRun ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`}
                                    />
                                  </span>
                                ) : (
                                  <span
                                    className={`w-4 h-4 rounded-full ${isRun ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`}
                                    style={{
                                      boxShadow: isRun ? '0 0 18px var(--v-ok)' : '0 0 18px var(--v-gold)',
                                    }}
                                  />
                                )}
                                {subHubTotal > 0 && (
                                  <span
                                    title={`SUB ${subHubAtivos}/${subHubTotal}`}
                                    className={`absolute -top-1.5 -right-2.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border font-mono-vitral text-[9px] leading-none shadow-md ${
                                      subHubAtivos > 0
                                        ? 'border-v-ok/80 bg-v-surface/95 text-v-ok'
                                        : 'border-[var(--v-temp-border)] bg-v-surface/95 text-[var(--v-temp)]'
                                    }`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${
                                        subHubAtivos > 0 ? 'bg-v-ok v-pulse-dot' : 'bg-[var(--v-temp)] opacity-80'
                                      }`}
                                    />
                                    <span>{subHubAtivos > 0 ? `+${subHubAtivos}` : subHubTotal}</span>
                                  </span>
                                )}
                                <span className="absolute top-full mt-2 left-1/2 -translate-x-1/2 whitespace-nowrap font-serif-vitral text-xs text-v-accent tracking-wider drop-shadow pointer-events-none">
                                  {orq.nome}
                                </span>
                              </>
                            ) : (
                              <>
                                <div className="flex items-center justify-between gap-2 pb-2 border-b border-v-subtle">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${isRun ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`} />
                                    <span className="font-serif-vitral text-sm text-v-accent tracking-wider truncate">
                                      {orq.nome}
                                    </span>
                                  </div>
                                  <span
                                    className={`font-mono-vitral text-[11px] px-2 py-0.5 rounded-full border ${
                                      isRun ? 'text-v-ok border-v-ok/50 bg-v-ok/10' : 'text-v-accent border-v-accent-dim bg-v-surface'
                                    }`}
                                  >
                                    {orq.estado}
                                  </span>
                                </div>
                                <div className="mt-2 flex items-center justify-between gap-2 font-mono-vitral text-[11px] text-v-muted">
                                  <span className="truncate">{orq.modelo}</span>
                                  {expandido && (
                                    <span className="text-v-dim shrink-0">
                                      {orq.syncRegras} · {formatarHoraCurta(orq.ultimaAtividade)}
                                    </span>
                                  )}
                                </div>
                                {swHub && (
                                  <div className="mt-2 pt-1.5 border-t border-v-subtle flex items-center justify-between gap-2">
                                    <span className="font-mono-vitral text-[10px] text-v-dim">
                                      Swarm {swHub.workers.filter(w => w.estado === 'working').length}/
                                      {swHub.workers.filter(w => w.estado !== 'killed').length}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      {swHub.workers
                                        .filter(w => w.estado !== 'killed')
                                        .map(w => (
                                          <span
                                            key={w.id}
                                            title={`@${w.id} · ${w.estado}`}
                                            className={`w-1.5 h-1.5 rounded-full ${classeDotWorker(w.estado)}`}
                                          />
                                        ))}
                                    </div>
                                  </div>
                                )}
                                {subHubTotal > 0 && (
                                  <div className="mt-2 pt-1.5 border-t border-v-subtle space-y-1">
                                    <div className="flex items-center justify-between gap-2 font-mono-vitral text-[10px]">
                                      <span className={subHubAtivos > 0 ? 'text-v-ok' : 'text-[var(--v-temp)]'}>
                                        SUB {subHubAtivos}/{subHubTotal}
                                      </span>
                                      <div className="flex items-center gap-1">
                                        {subsHub.map(sub => (
                                          <span
                                            key={`t-hub-sub-dot-${sub.conversationId}`}
                                            title={`${sub.nome} · ${sub.estado}`}
                                            className={`w-1.5 h-1.5 rounded-full ${classeDotSubagente(sub.estado)}`}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-1">
                                      {subsHub.map(sub => {
                                        const rodandoSub = sub.estado === 'RUNNING';
                                        return (
                                          <span
                                            key={`t-hub-sub-${sub.conversationId}`}
                                            title={`${sub.nome} · ${sub.tipoAgente}${sub.modelo ? ` · ${sub.modelo}` : ''}`}
                                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border font-mono-vitral text-[9px] truncate ${
                                              rodandoSub
                                                ? 'border-v-ok/60 bg-v-ok/10 text-v-ivory'
                                                : 'border-[var(--v-temp-border)] bg-[var(--v-temp-bg)] text-v-soft'
                                            }`}
                                          >
                                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${classeDotSubagente(sub.estado)}`} />
                                            <span className="truncate">{sub.nome}</span>
                                          </span>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                                <div className={`v-expand-grid ${expandido ? 'v-expand-grid-open' : ''}`}>
                                  <div className="overflow-hidden">
                                    <p className="mt-2 text-xs text-v-soft line-clamp-2">
                                      {orq.atividadeAtual || orq.resumo || 'Em standby'}
                                    </p>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })()}

                    {laterais.map(no => {
                      const p = geo.posicoes.get(no.id);
                      if (!p) return null;
                      const ehTemp = ehNoTemporario(no);
                      const key = `${projeto.slug}:${no.id}`;
                      const isRun = no.estado === 'RUNNING';
                      const isSel = selecionado?.slug === projeto.slug && selecionado.noId === no.id;
                      const desync = !ehTemp && no.syncRegras !== projeto.ultimaVersaoRegras;
                      const hasAlert = no.estado === 'BLOCKED' || desync;
                      const expandido = hoveredKey === key || isSel;
                      const sw = swarmsPorNoId.get(no.id);
                      const vivos = sw ? sw.workers.filter(w => w.estado !== 'killed') : [];
                      const swW = vivos.filter(w => w.estado === 'working').length;
                      const { ativos: subNoAtivos, total: subNoTotal, lista: subsNo } = contarSubagentes(
                        no,
                        filtroSubagentes,
                        agoraSubMs,
                      );
                      const modoCircularCompacto = ehCircularCompacto && !expandido;
                      const dimLat = ehAnel ? 44 : 46;

                      return (
                        <div
                          key={key}
                          data-vitral-node="true"
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            setSelecionado({ slug: projeto.slug, noId: no.id });
                            setInspetorAberto(true);
                          }}
                          onMouseEnter={() => setHoveredKey(key)}
                          onMouseLeave={() => setHoveredKey(null)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              setSelecionado({ slug: projeto.slug, noId: no.id });
                              setInspetorAberto(true);
                            }
                          }}
                          style={{
                            width: modoCircularCompacto ? `${dimLat}px` : `${CARD_W}px`,
                            height: modoCircularCompacto ? `${dimLat}px` : undefined,
                            left: `${p.x}px`,
                            top: `${p.y}px`,
                            transform: 'translate(-50%, -50%)',
                          }}
                          className={`v-node-shell v-node-lateral ${expandido ? 'v-node-expanded' : ''} ${subNoTotal > 0 ? 'v-node-has-sub' : ''} pointer-events-auto vitral-focus absolute border cursor-pointer transition-all ${
                            modoCircularCompacto ? 'flex items-center justify-center p-0 overflow-visible border-2' : 'rounded-lg p-3'
                          } ${
                            ehTemp ? 'v-card-temp' : ''
                          } ${
                            hoveredKey === key || isSel
                              ? 'bg-v-elev/95 border-v-accent z-30'
                              : hasAlert
                                ? ehAnel && !expandido
                                  ? 'bg-transparent border-v-crimson z-10'
                                  : 'bg-v-card/90 border-v-crimson z-10'
                                : isRun
                                  ? ehAnel && !expandido
                                    ? ehTemp
                                      ? 'bg-transparent border-[var(--v-temp)] z-10'
                                      : 'bg-transparent border-v-ok z-10'
                                    : ehTemp
                                      ? 'bg-v-card/90 border-[var(--v-temp)] z-10'
                                      : 'bg-v-card/90 border-v-ok/80 z-10'
                                  : ehAnel && !expandido
                                    ? ehTemp
                                      ? 'bg-transparent border-[var(--v-temp-border)] z-10'
                                      : 'bg-transparent border-v-accent-dim z-10'
                                    : ehTemp
                                      ? 'bg-v-card/85 border-[var(--v-temp-border)] z-10'
                                      : 'bg-v-card/88 border-v-subtle z-10'
                          }`}
                        >
                          {modoCircularCompacto ? (
                            <>
                              {ehAnel ? (
                                <span
                                  className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                                    isRun
                                      ? 'border-v-ok/70'
                                      : hasAlert
                                        ? 'border-v-err/70'
                                        : ehTemp
                                          ? 'border-[var(--v-temp)]'
                                          : 'border-v-accent/60'
                                  }`}
                                >
                                  <span
                                    className={`w-2 h-2 rounded-full ${
                                      isRun ? 'bg-v-ok v-pulse-dot' : hasAlert ? 'bg-v-err' : ehTemp ? 'v-dot-temp' : 'bg-v-accent'
                                    }`}
                                  />
                                </span>
                              ) : (
                                <span
                                  className={`w-3 h-3 rounded-full ${
                                    isRun ? 'bg-v-ok v-pulse-dot' : hasAlert ? 'bg-v-err' : ehTemp ? 'v-dot-temp' : 'bg-v-accent'
                                  }`}
                                  style={{
                                    boxShadow: isRun
                                      ? '0 0 12px var(--v-ok)'
                                      : hasAlert
                                        ? '0 0 12px var(--v-err)'
                                        : '0 0 10px var(--v-gold)',
                                  }}
                                />
                              )}
                              {subNoTotal > 0 && (
                                <span
                                  title={`SUB ${subNoAtivos}/${subNoTotal}`}
                                  className={`absolute -top-1.5 -right-2.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border font-mono-vitral text-[9px] leading-none shadow-md ${
                                    subNoAtivos > 0
                                      ? 'border-v-ok/80 bg-v-surface/95 text-v-ok'
                                      : 'border-[var(--v-temp-border)] bg-v-surface/95 text-[var(--v-temp)]'
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      subNoAtivos > 0 ? 'bg-v-ok v-pulse-dot' : 'bg-[var(--v-temp)] opacity-80'
                                    }`}
                                  />
                                  <span>{subNoAtivos > 0 ? `+${subNoAtivos}` : subNoTotal}</span>
                                </span>
                              )}
                              <span className="absolute top-full mt-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-medium text-v-ivory/90 drop-shadow pointer-events-none">
                                {no.nome}
                              </span>
                            </>
                          ) : (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  {ehTemp ? (
                                    <span
                                      className={`w-2 h-2 rounded-full shrink-0 v-dot-temp flex items-center justify-center ${
                                        isRun ? 'v-pulse-dot' : ''
                                      }`}
                                    >
                                      {isRun && <span className="w-1 h-1 rounded-full bg-v-ok" />}
                                    </span>
                                  ) : (
                                    <span
                                      className={`w-2 h-2 rounded-full shrink-0 ${
                                        isRun ? 'bg-v-ok v-pulse-dot' : hasAlert ? 'bg-v-err' : 'bg-v-accent'
                                      }`}
                                    />
                                  )}
                                  <span className="font-semibold text-xs text-v-ivory truncate">{no.nome}</span>
                                  {ehTemp && (
                                    <span className="v-badge-temp font-mono-vitral text-[9px] uppercase px-1 py-0.5 rounded shrink-0">
                                      TEMP
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`font-mono-vitral text-[10px] ${
                                    isRun ? 'text-v-ok' : hasAlert ? 'text-v-err' : 'text-v-dim'
                                  }`}
                                  style={ehTemp && !isRun && !hasAlert ? { color: 'var(--v-temp)' } : undefined}
                                >
                                  {no.estado}
                                </span>
                              </div>
                              <div className="mt-1.5 flex items-center justify-between gap-2 font-mono-vitral text-[11px] text-v-muted">
                                <span className="truncate">{no.modelo}</span>
                                <div className="flex items-center gap-1 shrink-0">
                                  {no.ordemAtual && (
                                    <span className="px-1.5 py-0.5 rounded bg-v-bg border border-v-border text-v-accent text-[10px]">
                                      {no.ordemAtual}
                                    </span>
                                  )}
                                  {ehTemp ? (
                                    <span className="text-[10px]" style={{ color: 'var(--v-temp)' }}>
                                      efêmera
                                    </span>
                                  ) : (
                                    (desync || expandido) && (
                                      <span className={desync ? 'text-v-err' : 'text-v-ok'}>{no.syncRegras}</span>
                                    )
                                  )}
                                </div>
                              </div>
                              {sw && (
                                <div className="mt-2 pt-1.5 border-t border-v-subtle flex items-center justify-between gap-2">
                                  <span className="font-mono-vitral text-[10px] text-v-dim">
                                    SW {swW}/{vivos.length}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    {vivos.map(w => (
                                      <span
                                        key={w.id}
                                        title={`@${w.id} · ${w.estado}`}
                                        className={`w-1.5 h-1.5 rounded-full ${classeDotWorker(w.estado)}`}
                                      />
                                    ))}
                                  </div>
                                </div>
                              )}
                              {subNoTotal > 0 && (
                                <div className="mt-2 pt-1.5 border-t border-v-subtle space-y-1">
                                  <div className="flex items-center justify-between gap-2 font-mono-vitral text-[10px]">
                                    <span className={subNoAtivos > 0 ? 'text-v-ok' : 'text-[var(--v-temp)]'}>
                                      SUB {subNoAtivos}/{subNoTotal}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      {subsNo.map(sub => (
                                        <span
                                          key={`t-sub-dot-${no.id}-${sub.conversationId}`}
                                          title={`${sub.nome} · ${sub.estado}`}
                                          className={`w-1.5 h-1.5 rounded-full ${classeDotSubagente(sub.estado)}`}
                                        />
                                      ))}
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-2 gap-1">
                                    {subsNo.map(sub => {
                                      const rodandoSub = sub.estado === 'RUNNING';
                                      return (
                                        <span
                                          key={`t-sub-${no.id}-${sub.conversationId}`}
                                          title={`${sub.nome} · ${sub.tipoAgente}${sub.modelo ? ` · ${sub.modelo}` : ''}`}
                                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border font-mono-vitral text-[9px] truncate ${
                                            rodandoSub
                                              ? 'border-v-ok/60 bg-v-ok/10 text-v-ivory'
                                              : 'border-[var(--v-temp-border)] bg-[var(--v-temp-bg)] text-v-soft'
                                          }`}
                                        >
                                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${classeDotSubagente(sub.estado)}`} />
                                          <span className="truncate">{sub.nome}</span>
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                              <div className={`v-expand-grid ${expandido ? 'v-expand-grid-open' : ''}`}>
                                <div className="overflow-hidden">
                                  <p className="mt-2 text-[11px] text-v-soft line-clamp-2">
                                    {no.atividadeAtual || no.resumo || no.faseAtual || 'Ocioso'}
                                  </p>
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="v-hud-island absolute bottom-3 left-3 z-20 inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-[11px]">
          <button
            type="button"
            title="Diminuir zoom (-)"
            onClick={() => ajustarZoomCentro(-0.1)}
            className="vitral-focus px-2 py-0.5 rounded-full hover:bg-v-card text-v-muted hover:text-v-ivory"
          >
            −
          </button>
          <button
            type="button"
            title="Enquadrar todos os projetos (0)"
            onClick={enquadrarEspaco}
            className="vitral-focus font-mono-vitral px-2 py-0.5 rounded-full hover:bg-v-card text-v-accent"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            title="Aumentar zoom (+)"
            onClick={() => ajustarZoomCentro(0.1)}
            className="vitral-focus px-2 py-0.5 rounded-full hover:bg-v-card text-v-muted hover:text-v-ivory"
          >
            +
          </button>
          <span className="w-px h-3.5 bg-v-subtle mx-0.5" />
          <button
            type="button"
            onClick={() => setInspetorAberto(v => !v)}
            className={`vitral-focus px-2.5 py-0.5 rounded-full ${
              inspetorAberto ? 'bg-v-elev text-v-accent font-medium' : 'text-v-muted hover:text-v-ivory hover:bg-v-card'
            }`}
          >
            Inspetor
          </button>
        </div>

        {setorAlvoZoom && (
          <div className="v-hud-island v-fade-slide absolute bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-4 py-2 rounded-full space-y-1.5 min-w-[260px]">
            <div className="text-[11px] text-v-ivory text-center">
              Aproximando de <span className="font-serif-vitral text-v-accent">{setorAlvoZoom.nome}</span> — continue para entrar
            </div>
            <div className="h-1 w-full rounded-full bg-v-card overflow-hidden">
              <div
                className="h-full bg-v-accent transition-all duration-100"
                style={{ width: `${setorAlvoZoom.progressoPct}%` }}
              />
            </div>
          </div>
        )}

        {customizacao.mostrarMinimapa && (viewW < mundoW * 0.94 || viewH < mundoH * 0.94) && (
          <div
            data-vitral-node="true"
            style={{ width: `${miniW}px`, height: `${miniH}px` }}
            onPointerDown={e => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
              focarPonto(rx * mundoW, ry * mundoH, zoom);
            }}
            className="v-hud-island hidden sm:block absolute bottom-3 right-3 z-20 rounded-3xl overflow-hidden cursor-crosshair"
          >
            <svg width={miniW} height={miniH} viewBox={`0 0 ${mundoW} ${mundoH}`} className="block">
              <line x1={mundoW / 2} y1={0} x2={mundoW / 2} y2={mundoH} stroke="var(--v-gold)" strokeOpacity={0.14} strokeWidth={8} />
              <line x1={0} y1={mundoH / 2} x2={mundoW} y2={mundoH / 2} stroke="var(--v-gold)" strokeOpacity={0.14} strokeWidth={8} />
              <circle
                cx={mundoW / 2}
                cy={mundoH / 2}
                r={Math.min(mundoW, mundoH) * 0.34}
                fill="none"
                stroke="var(--v-gold)"
                strokeOpacity={0.14}
                strokeWidth={8}
                strokeDasharray="36 28"
              />
              <rect
                x={viewX}
                y={viewY}
                width={viewW}
                height={viewH}
                rx={42}
                fill="var(--v-gold)"
                fillOpacity={0.12}
                stroke="var(--v-gold)"
                strokeWidth={20}
              />
              {setores.map(s =>
                semMolduras ? (
                  <circle
                    key={`mm-${s.projeto.slug}`}
                    cx={s.x + s.w / 2}
                    cy={s.y + s.h / 2}
                    r={Math.min(s.w, s.h) * 0.42}
                    fill="none"
                    stroke={
                      s.projeto.runningCount > 0
                        ? 'var(--v-ok)'
                        : s.projeto.slug === projetoAtivoSlug
                          ? 'var(--v-gold)'
                          : 'var(--v-border)'
                    }
                    strokeWidth={18}
                  />
                ) : (
                  <rect
                    key={`mm-${s.projeto.slug}`}
                    x={s.x}
                    y={s.y}
                    width={s.w}
                    height={s.h}
                    rx={24}
                    fill="none"
                    stroke={
                      s.projeto.runningCount > 0
                        ? 'var(--v-ok)'
                        : s.projeto.slug === projetoAtivoSlug
                          ? 'var(--v-gold)'
                          : 'var(--v-border)'
                    }
                    strokeWidth={18}
                  />
                ),
              )}
            </svg>
          </div>
        )}
      </div>

      {selecionadoProj && selecionadoNo && inspetorAberto && (
        <aside className="v-drawer-in w-full sm:w-[370px] shrink-0 h-full overflow-y-auto vitral-scroll border-l border-v-accent-dim/70 bg-v-surface/98 p-4 space-y-4 z-30 absolute sm:static right-0 top-0 bottom-0">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-v-subtle">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap font-mono-vitral text-[11px] text-v-dim">
                <span>
                  {selecionadoProj.nome} · {ehNoTemporario(selecionadoNo) ? 'SESSÃO TEMPORÁRIA' : selecionadoNo.tipo}
                </span>
                {ehNoTemporario(selecionadoNo) && (
                  <span className="v-badge-temp text-[9px] uppercase px-1.5 py-0.5 rounded">Efêmera</span>
                )}
              </div>
              <h3 className="font-serif-vitral text-lg text-v-accent truncate">{selecionadoNo.nome}</h3>
            </div>
            <button
              type="button"
              onClick={() => setInspetorAberto(false)}
              className="vitral-focus px-2 py-1 rounded border border-v-border text-xs text-v-muted hover:text-v-ivory"
            >
              ×
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded border border-v-subtle bg-v-card">
              <div className="text-[10px] uppercase text-v-dim">Estado</div>
              <div className={`font-mono-vitral mt-0.5 ${selecionadoNo.estado === 'RUNNING' ? 'text-v-ok' : 'text-v-ivory'}`}>
                {selecionadoNo.estado}
              </div>
            </div>
            <div className="p-2.5 rounded border border-v-subtle bg-v-card">
              <div className="text-[10px] uppercase text-v-dim">Modelo</div>
              <div className="font-mono-vitral mt-0.5 text-v-ivory truncate">{selecionadoNo.modelo}</div>
            </div>
          </div>

          {selecionadoNo.divergenciaModelo && selecionadoNo.modeloDetectado && (
            <div className="p-2.5 rounded border border-v-crimson bg-v-blood/50 text-xs text-v-err">
              Último turno real rodou em <span className="font-mono-vitral">{selecionadoNo.modeloDetectado}</span>.
            </div>
          )}

          <div className="p-3 rounded border border-v-subtle bg-v-card space-y-1 text-xs">
            <div className="text-[10px] uppercase text-v-dim">Atividade atual</div>
            <p className="text-v-soft leading-relaxed">
              {selecionadoNo.atividadeAtual || selecionadoNo.resumo || 'Em standby'}
            </p>
          </div>

          {(() => {
            const { ativos: subSelAtivos, total: subSelTotal, lista: subsSel } = contarSubagentes(
              selecionadoNo,
              filtroSubagentes,
              agoraSubMs,
            );
            if (subSelTotal === 0) return null;
            return (
              <div className="p-3 rounded border border-v-subtle bg-v-card space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-v-accent">Subagentes</span>
                  <span className="font-mono-vitral text-[11px] text-v-muted">
                    {subSelAtivos}/{subSelTotal}
                  </span>
                </div>
                <div className="space-y-2">
                  {subsSel.map(sub => {
                    const rodandoSub = sub.estado === 'RUNNING';
                    return (
                      <div
                        key={`t-insp-sub-${sub.conversationId}`}
                        className={`p-2 rounded border space-y-1 ${
                          rodandoSub
                            ? 'border-v-ok/50 bg-v-surface'
                            : 'border-v-subtle bg-v-surface'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 min-w-0 font-medium text-v-ivory">
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${classeDotSubagente(sub.estado)}`} />
                            <span className="truncate">{sub.nome}</span>
                          </span>
                          <span
                            className={`font-mono-vitral text-[10px] px-1.5 py-0.5 rounded-full border shrink-0 ${
                              rodandoSub
                                ? 'border-v-ok/60 bg-v-ok/10 text-v-ok'
                                : 'border-[var(--v-temp-border)] bg-[var(--v-temp-bg)] text-[var(--v-temp)]'
                            }`}
                          >
                            {sub.estado}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 font-mono-vitral text-[10px] text-v-dim">
                          <span className="truncate">
                            {sub.tipoAgente} · {sub.modelo || '—'}
                          </span>
                          <span className="shrink-0">{formatarHoraCurta(sub.ultimaAtividade)}</span>
                        </div>
                        {sub.atividadeAtual && (
                          <p className="text-[11px] text-v-soft leading-snug line-clamp-2">
                            {sub.atividadeAtual}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {selecionadoNo.tokens && (
            <div className="p-3 rounded border border-v-subtle bg-v-card flex items-center justify-between text-xs font-mono-vitral">
              <span className="text-v-accent">
                Hoje: {formatarTokensCurtos(selecionadoNo.tokens.entradaHoje)} in /{' '}
                {formatarTokensCurtos(selecionadoNo.tokens.saidaHoje)} out
              </span>
              <span className="text-v-ok">{selecionadoNo.tokens.taxaCachePct}% cache</span>
            </div>
          )}

          {selecionadoSwarm && (
            <div className="p-3 rounded border border-v-subtle bg-v-card space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-serif-vitral text-v-accent truncate">{selecionadoSwarm.titulo}</span>
                <span className="font-mono-vitral text-[11px] text-v-dim">
                  {selecionadoSwarm.workers.filter(w => w.estado === 'working').length}/
                  {selecionadoSwarm.workers.filter(w => w.estado !== 'killed').length}
                </span>
              </div>
              <div className="space-y-1">
                {selecionadoSwarm.workers
                  .filter(w => w.estado !== 'killed')
                  .map(w => (
                    <div key={w.id} className="flex items-center justify-between gap-2 font-mono-vitral text-[11px]">
                      <span className="flex items-center gap-1.5 text-v-ivory truncate">
                        <span className={`w-1.5 h-1.5 rounded-full ${classeDotWorker(w.estado)}`} />
                        @{w.id}
                      </span>
                      <span className="text-v-dim shrink-0">{w.modeloCurto || w.modelo}</span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => aoAbrirProjeto(selecionadoProj.slug, selecionadoNo.id)}
            className="vitral-focus w-full py-2 px-3 rounded-lg border border-v-accent-dim bg-v-elev hover:border-v-accent text-xs font-medium text-v-accent"
          >
            Abrir no projeto {selecionadoProj.nome} →
          </button>
        </aside>
      )}

      {coreProjetoVivo && (
        <DespachoCoreModal
          aberto={despachoCoreAberto}
          projetoCore={coreProjetoVivo}
          satelites={satelitesProjetosVivos}
          aoFechar={() => setDespachoCoreAberto(false)}
          aoSucesso={msg => {
            aoNotificar?.(msg);
            aoAtualizar?.();
          }}
        />
      )}

      {coreProjetoVivo && (
        <PainelCoreModal
          aberto={painelCoreAberto}
          projetoCore={coreProjetoVivo}
          aoFechar={() => setPainelCoreAberto(false)}
          aoAbrirDespacho={() => {
            setPainelCoreAberto(false);
            setDespachoCoreAberto(true);
          }}
          aoAbrirProjeto={slug => aoAbrirProjeto(slug)}
          aoNotificar={aoNotificar}
          aoAtualizar={aoAtualizar}
        />
      )}
    </section>
  );
}
