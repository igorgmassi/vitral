import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  FAMILIAS_MODELO,
  NIVEIS_ESFORCO,
  buscarReplayApi,
  calibrarEsforcoLoteApi,
  calibrarModeloNoApi,
  confirmarSyncApi,
  montarNomeModelo,
  parsearModeloEsforco,
  sincronizarObsidianApi,
} from '../api';
import type { ConfigCustomizacao, EspacamentoHub, EstiloGrafoTorre, ModoSwarmTorre } from '../customizacao';
import { GrafoFundoTorre, encontrarDocsRelacionadosAoNo, type FocoAgenteGrafo } from './GrafoFundoTorre';
import {
  ARVORE_W,
  CARD_W,
  CLUSTER_PAD_X,
  HUB_W,
  SATELITE_W,
  calcularGeometriaTorre,
} from '../layout-torre';
import { formatarTokensCurtos } from '../notificacoes';
import { contarSubagentesFiltrados, filtrarSubagentesTorre } from '../subagentes-filtro';
import type {
  EstadoProjetoCompleto,
  EventoReplay,
  NoEquipe,
  NoGrafoConhecimento,
  SubagenteConversa,
  SwarmEnxame,
  SwarmWorker,
  VisaoAtiva,
} from '../types';

interface Props {
  estado: EstadoProjetoCompleto;
  swarms: SwarmEnxame[];
  customizacao: ConfigCustomizacao;
  aoAlterarCustomizacao: (parcial: Partial<ConfigCustomizacao>) => void;
  aoAbrirPerfisEsforco: () => void;
  aoAbrirDocumento?: (doc: NoGrafoConhecimento) => void;
  totalProjetos?: number;
  aoVerTodosProjetos?: () => void;
  focarNoId?: string | null;
  aoConsumirFocoNo?: () => void;
  aoNavegar: (visao: VisaoAtiva, extra?: { swarmId?: string }) => void;
  aoNotificar: (msg: string) => void;
  aoAtualizar: () => void;
}

type FiltroCanvas = 'todos' | 'running' | 'alertas' | 'sem-nucleos' | 'temporarias' | 'sem-temporarias';

function ehNoTemporario(no: NoEquipe): boolean {
  return no.tipo === 'temporario' || Boolean(no.temporario);
}

const MODOS_SWARM_OPCOES: Array<{ id: ModoSwarmTorre; label: string }> = [
  { id: 'satelites', label: 'Satélites' },
  { id: 'colmeia', label: 'Colmeia' },
  { id: 'arvore', label: 'Árvore' },
  { id: 'cluster', label: 'Zona' },
  { id: 'faixa-viva', label: 'HUD' },
  { id: 'oculto', label: 'Off' },
];

const ESPACAMENTOS_OPCOES: Array<{ id: EspacamentoHub; label: string }> = [
  { id: 'compacto', label: 'Compacto' },
  { id: 'normal', label: 'Normal' },
  { id: 'amplo', label: 'Amplo' },
];

const ESTILOS_GRAFO_OPCOES: Array<{ id: EstiloGrafoTorre; label: string }> = [
  { id: 'constelacao', label: 'Constelação' },
  { id: 'nebulosa', label: 'Nebulosa' },
  { id: 'blueprint', label: 'Blueprint' },
  { id: 'orbital', label: 'Orbital' },
  { id: 'oculto', label: 'Oculto' },
];

function montarCaminhoSvg(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  forma: ConfigCustomizacao['formaConexao'],
): string {
  if (forma === 'reta') {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  if (forma === 'ortogonal') {
    const xm = (x1 + x2) / 2;
    return `M ${x1} ${y1} L ${xm} ${y1} L ${xm} ${y2} L ${x2} ${y2}`;
  }
  const dx = (x2 - x1) * 0.42;
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function criarSwarmPrevia(noIdAlvo: string): SwarmEnxame {
  return {
    id: 'demo-swarm-previa',
    titulo: 'PRÉVIA DEMO · Enxame Multi-Papéis',
    objetivo: 'Exemplo visual dos trabalhadores para testar os modos na Torre Espacial',
    situacao: 'ativo',
    timeIdVinculado: noIdAlvo,
    ordemIdVinculada: null,
    atualizadoEm: new Date().toISOString(),
    grupos: [
      { nome: 'Backend & Contrato', feito: 3, total: 4 },
      { nome: 'Interface & Testes', feito: 2, total: 3 },
    ],
    workers: [
      {
        id: 'planejador',
        papel: 'Planejamento',
        estado: 'waiting',
        workspace: 'inherit',
        modelo: 'Neon High',
        foco: 'Aguardando conclusão dos testes para liberar revisão',
        ultimaAtividade: new Date().toISOString(),
      },
      {
        id: 'dev-back',
        papel: 'Desenvolvimento API',
        estado: 'working',
        workspace: 'share',
        modelo: 'Carbon High',
        foco: 'Implementando endpoint e validação de schema',
        ultimaAtividade: new Date().toISOString(),
      },
      {
        id: 'dev-front',
        papel: 'Desenvolvimento UI',
        estado: 'working',
        workspace: 'share',
        modelo: 'Carbon Medium',
        foco: 'Ajustando componentes visuais e estados de erro',
        ultimaAtividade: new Date().toISOString(),
      },
      {
        id: 'revisor',
        papel: 'Revisão Independente',
        estado: 'waiting',
        workspace: 'inherit',
        modelo: 'Neon High',
        foco: 'Pronto para auditar diff em worktree isolado',
        ultimaAtividade: new Date().toISOString(),
      },
      {
        id: 'devops',
        papel: 'Deploy & Verificação',
        estado: 'stopped',
        workspace: 'inherit',
        modelo: 'Carbon Low',
        foco: 'Sob demanda após aprovação de PR',
        ultimaAtividade: new Date().toISOString(),
      },
    ],
    quadro: [
      {
        id: 'msg-demo-1',
        hora: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        de: '@dev-back',
        para: '@dev-front',
        texto: 'Contrato publicado e rota de consulta disponível.',
      },
      {
        id: 'msg-demo-2',
        hora: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        de: '@planejador',
        para: '@revisor',
        texto: 'Assim que os testes verdes fecharem, iniciar auditoria.',
      },
    ],
  };
}

function corEstadoWorkerVar(estado: SwarmWorker['estado']): string {
  if (estado === 'working') return 'var(--v-ok)';
  if (estado === 'waiting') return 'var(--v-gold)';
  if (estado === 'stopped') return 'var(--v-dim)';
  return 'var(--v-err)';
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

export function TorreView({
  estado,
  swarms,
  customizacao,
  aoAlterarCustomizacao,
  aoAbrirPerfisEsforco,
  aoAbrirDocumento,
  totalProjetos = 1,
  aoVerTodosProjetos,
  focarNoId,
  aoConsumirFocoNo,
  aoNavegar,
  aoNotificar,
  aoAtualizar,
}: Props) {
  const nos = estado.registro.nos;
  const [selectedId, setSelectedId] = useState<string>(nos[0]?.id ?? 'orquestrador');
  const [selectedWorkerKey, setSelectedWorkerKey] = useState<{ noId: string; workerId: string } | null>(null);
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredWorkerId, setHoveredWorkerId] = useState<string | null>(null);
  const [filtroCanvas, setFiltroCanvas] = useState<FiltroCanvas>('todos');
  const [inspetorAberto, setInspetorAberto] = useState<boolean>(customizacao.inspetorInicial);
  const [previaSwarmAtiva, setPreviaSwarmAtiva] = useState<boolean>(false);
  const [hudSwarmRecolhido, setHudSwarmRecolhido] = useState<boolean>(false);
  const [menuFiltroAberto, setMenuFiltroAberto] = useState<boolean>(false);
  const [menuVisAberto, setMenuVisAberto] = useState<boolean>(false);
  const [soDocsRelacionados, setSoDocsRelacionados] = useState<boolean>(false);
  const [replayAberto, setReplayAberto] = useState<boolean>(false);
  const [replayEventos, setReplayEventos] = useState<EventoReplay[]>([]);
  const [replayIndice, setReplayIndice] = useState<number>(0);
  const [replayTocando, setReplayTocando] = useState<boolean>(false);
  const [replayVelocidade, setReplayVelocidade] = useState<1 | 2 | 4>(1);
  const [zoom, setZoom] = useState<number>(0.82);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 24, y: 24 });
  const [arrastando, setArrastando] = useState<boolean>(false);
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
  const enquadrouInicialRef = useRef<boolean>(false);
  const fitZoomRef = useRef<number>(0.82);
  const montadoEmRef = useRef<number>(Date.now());
  const transicaoSaidaRef = useRef<boolean>(false);

  const podeSairParaTodos = totalProjetos > 1 && Boolean(aoVerTodosProjetos);
  const limiarSaida = Math.max(0.24, Math.min(fitZoomRef.current * 0.72, 0.55));
  const limiarAvisoSaida = Math.min(fitZoomRef.current * 0.88, 0.78);
  const minZoom = podeSairParaTodos ? 0.22 : 0.35;

  const orq = nos.find(n => n.tipo === 'orquestrador') ?? nos[0];
  const times = nos.filter(n => n.tipo === 'time');
  const nucleos = nos.filter(n => n.tipo === 'nucleo');
  const temporarios = nos.filter(ehNoTemporario);
  const laterais = [...times, ...nucleos, ...temporarios];

  const slugProjeto = estado.manifesto.projeto.slug;

  const swarmsDoProjeto = useMemo(
    () =>
      swarms.filter(
        s =>
          (!s.timeIdVinculado && s.projetoSlug === slugProjeto) ||
          nos.some(
            n =>
              (n.swarmId && s.id === n.swarmId) ||
              (n.conversationId && s.id === n.conversationId) ||
              (!n.conversationId && s.projetoSlug === slugProjeto && s.timeIdVinculado === n.id),
          ),
      ),
    [swarms, nos, slugProjeto],
  );

  const swarmsExibidos = useMemo(() => {
    if (swarmsDoProjeto.length > 0) return swarmsDoProjeto;
    if (previaSwarmAtiva) {
      return [criarSwarmPrevia(times[0]?.id ?? orq?.id ?? 'orquestrador')];
    }
    return [];
  }, [swarmsDoProjeto, previaSwarmAtiva, times, orq]);

  const ehPreviaDemo = swarmsDoProjeto.length === 0 && previaSwarmAtiva;

  const swarmDoNo = useCallback(
    (no: NoEquipe): SwarmEnxame | undefined =>
      swarmsExibidos.find(
        s =>
          (no.swarmId && s.id === no.swarmId) ||
          (no.conversationId && s.id === no.conversationId) ||
          (!no.conversationId && s.projetoSlug === slugProjeto && s.timeIdVinculado === no.id),
      ),
    [swarmsExibidos, slugProjeto],
  );

  const selected = nos.find(n => n.id === selectedId) ?? nos[0];
  const runningCount = nos.filter(n => n.estado === 'RUNNING').length;
  const activeOrders = estado.ordens.filter(o => o.status !== 'concluida' && o.status !== 'cancelada').length;

  let swarmWorking = 0;
  let swarmTotal = 0;
  for (const sw of swarmsExibidos) {
    for (const w of sw.workers) {
      if (w.estado !== 'killed') swarmTotal += 1;
      if (w.estado === 'working') swarmWorking += 1;
    }
  }

  const filtroSubagentes = customizacao.filtroSubagentesTorre;
  const temSubagentesOciosos = useMemo(
    () => nos.some(n => (n.subagentes ?? []).some(s => s.estado !== 'RUNNING' && s.estado !== 'KILLED')),
    [nos],
  );

  useEffect(() => {
    setAgoraSubMs(Date.now());
    if (!temSubagentesOciosos || filtroSubagentes === 'ativos') return;
    const id = setInterval(() => setAgoraSubMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [temSubagentesOciosos, filtroSubagentes]);

  let subAtivosTotal = 0;
  let subTotalGeral = 0;
  for (const no of nos) {
    const c = contarSubagentes(no, filtroSubagentes, agoraSubMs);
    subAtivosTotal += c.ativos;
    subTotalGeral += c.total;
  }

  const lateraisVisiveis = useMemo(
    () =>
      laterais.filter(no => {
        const desync = no.syncRegras !== estado.registro.ultimaVersaoRegras;
        const hasAlert = no.estado === 'BLOCKED' || desync;
        if (filtroCanvas === 'running') return no.estado === 'RUNNING';
        if (filtroCanvas === 'alertas') return hasAlert;
        if (filtroCanvas === 'sem-nucleos') return no.tipo !== 'nucleo';
        if (filtroCanvas === 'temporarias') return ehNoTemporario(no);
        if (filtroCanvas === 'sem-temporarias') return !ehNoTemporario(no);
        return true;
      }),
    [laterais, estado.registro.ultimaVersaoRegras, filtroCanvas],
  );

  const swarmsPorNoId = useMemo(() => {
    const mapa = new Map<string, SwarmEnxame>();
    for (const no of [...(orq ? [orq] : []), ...lateraisVisiveis]) {
      const sw = swarmDoNo(no);
      if (sw) mapa.set(no.id, sw);
    }
    return mapa;
  }, [orq, lateraisVisiveis, swarmDoNo]);

  const temporariosVisiveis = useMemo(
    () => lateraisVisiveis.filter(ehNoTemporario),
    [lateraisVisiveis],
  );

  const geometria = useMemo(() => {
    const comSubsFiltrados = (n: NoEquipe): NoEquipe => ({
      ...n,
      subagentes: filtrarSubagentesTorre(n.subagentes, filtroSubagentes, agoraSubMs),
    });
    const lateraisGeo = lateraisVisiveis.map(comSubsFiltrados);
    return calcularGeometriaTorre({
      orq: orq ? comSubsFiltrados(orq) : undefined,
      times: lateraisGeo.filter(n => n.tipo === 'time'),
      nucleos: lateraisGeo.filter(n => n.tipo === 'nucleo'),
      temporarios: lateraisGeo.filter(ehNoTemporario),
      laterais: lateraisGeo,
      swarmsPorNoId,
      layoutHub: customizacao.layoutHub,
      modoSwarmTorre: customizacao.modoSwarmTorre,
      modoCardHub: customizacao.modoCardHub,
      espacamentoHub: customizacao.espacamentoHub,
    });
  }, [
    orq,
    lateraisVisiveis,
    swarmsPorNoId,
    filtroSubagentes,
    agoraSubMs,
    customizacao.layoutHub,
    customizacao.modoSwarmTorre,
    customizacao.modoCardHub,
    customizacao.espacamentoHub,
  ]);

  const { mundoW: mundoWReal, mundoH: mundoHReal, hubPos, posicoes, workersPosPorNoId, hubTextoX, tempTextoPos } =
    geometria;

  const enquadrarEspaco = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const padX = 48;
    const padY = 104;
    const zx = (rect.width - padX) / mundoWReal;
    const zy = (rect.height - padY) / mundoHReal;
    const z = Math.max(0.32, Math.min(1.15, Math.min(zx, zy)));
    fitZoomRef.current = z;
    setZoom(z);
    setPan({
      x: (rect.width - mundoWReal * z) / 2,
      y: (rect.height - mundoHReal * z) / 2 + 24,
    });
  }, [mundoWReal, mundoHReal]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setCanvasDim({ width: rect.width, height: rect.height });
      }
      if (!enquadrouInicialRef.current) {
        enquadrouInicialRef.current = true;
        enquadrarEspaco();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [enquadrarEspaco]);

  useEffect(() => {
    enquadrarEspaco();
  }, [
    customizacao.layoutHub,
    customizacao.modoSwarmTorre,
    customizacao.modoCardHub,
    customizacao.espacamentoHub,
    mundoWReal,
    mundoHReal,
    enquadrarEspaco,
  ]);

  const focarPonto = useCallback((xMundo: number, yMundo: number, novoZoom = 1.02) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const z = Math.max(0.38, Math.min(2.0, novoZoom));
    setZoom(z);
    setPan({
      x: rect.width / 2 - xMundo * z,
      y: rect.height / 2 - yMundo * z,
    });
  }, []);

  function aplicarZoomEm(anchorX: number, anchorY: number, delta: number) {
    const prox = Math.max(minZoom, Math.min(2.0, zoom + delta));
    if (
      delta < 0 &&
      podeSairParaTodos &&
      Date.now() - montadoEmRef.current > 650 &&
      !transicaoSaidaRef.current &&
      prox <= limiarSaida
    ) {
      transicaoSaidaRef.current = true;
      aoVerTodosProjetos!();
      return;
    }
    const fator = prox / zoom;
    setPan({
      x: anchorX - (anchorX - pan.x) * fator,
      y: anchorY - (anchorY - pan.y) * fator,
    });
    setZoom(prox);
  }

  const ajustarZoomCentro = useCallback(
    (delta: number) => {
      const el = canvasRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      aplicarZoomEm(rect.width / 2, rect.height / 2, delta);
    },
    [zoom, pan, minZoom, podeSairParaTodos, limiarSaida, aoVerTodosProjetos],
  );

  useEffect(() => {
    if (!focarNoId) return;
    const pos = posicoes.get(focarNoId);
    setSelectedId(focarNoId);
    setInspetorAberto(true);
    if (pos) {
      focarPonto(pos.x, pos.y, 1.05);
    }
    aoConsumirFocoNo?.();
  }, [focarNoId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuFiltroAberto(false);
        setMenuVisAberto(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '0' && !e.altKey) {
        enquadrarEspaco();
      } else if (e.key === '+' || e.key === '=') {
        ajustarZoomCentro(0.12);
      } else if (e.key === '-') {
        ajustarZoomCentro(-0.12);
      }
    };
    const onPointerDownDoc = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest('[data-torre-popover="true"]')) {
        setMenuFiltroAberto(false);
        setMenuVisAberto(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDownDoc);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDownDoc);
    };
  }, [enquadrarEspaco, ajustarZoomCentro]);

  useEffect(() => {
    const onVis = () => setPaginaVisivel(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (!replayAberto || !replayTocando || replayEventos.length === 0) return;
    const intervalo = Math.round(1400 / replayVelocidade);
    const id = setInterval(() => {
      setReplayIndice(curr => {
        if (curr + 1 >= replayEventos.length) {
          setReplayTocando(false);
          return curr;
        }
        return curr + 1;
      });
    }, intervalo);
    return () => clearInterval(id);
  }, [replayAberto, replayTocando, replayEventos.length, replayVelocidade]);

  async function alternarReplay() {
    if (replayAberto) {
      setReplayAberto(false);
      setReplayTocando(false);
      return;
    }
    try {
      const res = await buscarReplayApi(slugProjeto, 200);
      setReplayEventos(res.eventos);
      setReplayIndice(Math.max(0, res.eventos.length - 1));
      setReplayTocando(false);
      setReplayAberto(true);
    } catch (e) {
      aoNotificar(`Erro ao carregar Replay: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const eventoReplayAtual =
    replayAberto && replayEventos.length > 0 ? replayEventos[Math.min(replayIndice, replayEventos.length - 1)] : null;

  useEffect(() => {
    montadoEmRef.current = Date.now();
    transicaoSaidaRef.current = false;
  }, [estado.manifesto.projeto.slug]);

  function aoRodaMouse(e: ReactWheelEvent<HTMLDivElement>) {
    e.preventDefault();
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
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

  function selecionarWorkerNaTorre(noId: string, workerId: string) {
    setSelectedId(noId);
    setSelectedSubId(null);
    setSelectedWorkerKey({ noId, workerId });
    setInspetorAberto(true);
  }

  function selecionarSubagenteNaTorre(noId: string, subId: string) {
    setSelectedId(noId);
    setSelectedWorkerKey(null);
    setSelectedSubId(subId);
    setInspetorAberto(true);
  }

  const nodeSwarm = selected ? swarmDoNo(selected) : undefined;
  const workerDestacado =
    selected && selectedWorkerKey && selectedWorkerKey.noId === selected.id && nodeSwarm
      ? nodeSwarm.workers.find(w => w.id === selectedWorkerKey.workerId) ?? null
      : null;

  function formatarHoraCurta(iso?: string): string {
    if (!iso) return '-';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso.slice(11, 16) || '-';
    return dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function rotuloFonte(fonte?: NoEquipe['fonteEstadoVivo']): string {
    if (fonte === 'conversa') return 'Ao vivo · Conversa';
    if (fonte === 'swarm') return 'Ao vivo · Swarm';
    if (fonte === 'transcript') return 'Transcript';
    return 'Registro';
  }

  async function trocarModelo(noId: string, modelo: string) {
    try {
      await calibrarModeloNoApi(estado.manifesto.projeto.slug, noId, modelo);
      aoNotificar(`Modelo de ${noId} calibrado para ${modelo}`);
      aoAtualizar();
    } catch (e) {
      aoNotificar(`Erro ao calibrar modelo: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function trocarEsforcoWorker(workerId: string, modelo: string) {
    try {
      const atual = estado.preferencias?.esforcoWorkers ?? {};
      await calibrarEsforcoLoteApi({
        projeto: estado.manifesto.projeto.slug,
        alteracoesNos: [],
        esforcoWorkers: { ...atual, [workerId]: modelo },
        publicarNoMural: false,
      });
      aoNotificar(`Esforço alvo de @${workerId} definido para ${modelo}`);
      aoAtualizar();
    } catch (e) {
      aoNotificar(`Erro ao calibrar worker: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function sincronizarNo(noId: string) {
    try {
      const res = await confirmarSyncApi(estado.manifesto.projeto.slug, noId);
      aoNotificar(`Sync confirmado em ${res.versao}`);
      aoAtualizar();
    } catch (e) {
      aoNotificar(`Erro ao sincronizar: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const widgets = customizacao.hudWidgets;
  const formaNo = customizacao.formaNoTorre;
  const ehOrbe = formaNo === 'orbe';
  const ehAnel = formaNo === 'anel';
  const ehCircularCompacto = ehOrbe || ehAnel;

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

  const baseOpacity =
    customizacao.opacidadeConexao === 'sutil'
      ? 0.25
      : customizacao.opacidadeConexao === 'forte'
        ? 0.85
        : 0.52;
  const animarConexoes = customizacao.animacoes !== 'minimas';

  const docsDestacadosExecucao = useMemo(() => {
    const docs = estado.grafoConhecimento ?? [];
    const ids = new Set<string>();
    if (docs.length === 0) return ids;
    for (const no of nos) {
      if (no.estado !== 'RUNNING') continue;
      for (const idDoc of encontrarDocsRelacionadosAoNo(docs, no, estado.ordens)) {
        ids.add(idDoc);
      }
    }
    return ids;
  }, [estado.grafoConhecimento, estado.ordens, nos]);

  const focoAgenteGrafo = useMemo<FocoAgenteGrafo | null>(() => {
    const docs = estado.grafoConhecimento ?? [];
    if (docs.length === 0) return null;
    const alvoReplayId = eventoReplayAtual?.noId || (eventoReplayAtual ? orq?.id : null);
    const alvoId = alvoReplayId ?? hoveredId ?? (inspetorAberto ? selected?.id : null);
    if (!alvoId) return null;
    const noAlvo = nos.find(n => n.id === alvoId) ?? orq;
    if (!noAlvo) return null;
    const pos = posicoes.get(noAlvo.id) ?? (noAlvo.id === orq?.id ? hubPos : null);
    if (!pos) return null;
    const noComContextoReplay = eventoReplayAtual
      ? { ...noAlvo, atividadeAtual: `${eventoReplayAtual.alvo} ${eventoReplayAtual.resumo}` }
      : noAlvo;
    const relacionados = encontrarDocsRelacionadosAoNo(docs, noComContextoReplay, estado.ordens);
    if (relacionados.length === 0) return null;
    return {
      x: pos.x,
      y: pos.y,
      cor: eventoReplayAtual
        ? 'var(--v-gold)'
        : noAlvo.estado === 'RUNNING'
          ? 'var(--v-ok)'
          : ehNoTemporario(noAlvo)
            ? 'var(--v-temp)'
            : 'var(--v-gold)',
      docsIds: new Set(relacionados),
      nomeAgente: noAlvo.nome,
    };
  }, [estado.grafoConhecimento, estado.ordens, eventoReplayAtual, hoveredId, inspetorAberto, selected, nos, posicoes, orq, hubPos]);

  const nosComSwarm = useMemo(
    () =>
      [...(orq ? [orq] : []), ...lateraisVisiveis]
        .map(no => {
          const sw = swarmDoNo(no);
          const pos = posicoes.get(no.id);
          if (!sw || !pos) return null;
          return {
            no,
            sw,
            pos,
            workersPos: workersPosPorNoId.get(no.id) ?? new Map<string, { x: number; y: number }>(),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [orq, lateraisVisiveis, swarmDoNo, posicoes, workersPosPorNoId],
  );

  const caminhosLaterais = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const no of lateraisVisiveis) {
      const p = posicoes.get(no.id);
      if (!p) continue;
      mapa.set(no.id, montarCaminhoSvg(hubPos.x, hubPos.y, p.x, p.y, customizacao.formaConexao));
    }
    return mapa;
  }, [lateraisVisiveis, posicoes, hubPos, customizacao.formaConexao]);

  const caminhosSwarm = useMemo(() => {
    const mapa = new Map<string, string>();
    if (customizacao.modoSwarmTorre !== 'satelites' && customizacao.modoSwarmTorre !== 'arvore') {
      return mapa;
    }
    const forma = customizacao.modoSwarmTorre === 'arvore' ? 'ortogonal' : 'curva';
    for (const { no, sw, pos, workersPos } of nosComSwarm) {
      for (const w of sw.workers) {
        if (w.estado === 'killed') continue;
        const pw = workersPos.get(w.id);
        if (!pw) continue;
        mapa.set(`${no.id}:${w.id}`, montarCaminhoSvg(pos.x, pos.y, pw.x, pw.y, forma));
      }
    }
    return mapa;
  }, [nosComSwarm, customizacao.modoSwarmTorre]);

  const arestasLaterais = useMemo(() => {
    if (customizacao.estiloConexao === 'oculta') return [];
    const lista: Array<{
      id: string;
      d: string;
      cor: string;
      op: number;
      largura: number;
      conexaoAtiva: boolean;
      precisaStreamSubtil: boolean;
      usarTracejado: boolean;
      ehTemp: boolean;
    }> = [];
    for (const no of lateraisVisiveis) {
      const d = caminhosLaterais.get(no.id);
      if (!d) continue;
      const ehTemp = ehNoTemporario(no);
      const isRun = no.estado === 'RUNNING';
      const isSel = selected?.id === no.id;
      const isHov = hoveredId === no.id;
      const desync = !ehTemp && no.syncRegras !== estado.registro.ultimaVersaoRegras;
      const alert = no.estado === 'BLOCKED' || desync;
      const swNo = swarmDoNo(no);
      const swNoAtivo = Boolean(swNo && swNo.workers.some(w => w.estado === 'working'));
      const conexaoAtiva = isRun || swNoAtivo;
      const emFoco = isHov || isSel || conexaoAtiva || hoveredId === orq?.id;

      if (customizacao.estiloConexao === 'hover' && !isHov && !isSel && !conexaoAtiva && hoveredId !== orq?.id) {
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
        hoveredId && !emFoco
          ? 0.12
          : isSel || isHov || conexaoAtiva
            ? Math.min(1, baseOpacity + 0.35)
            : ehTemp
              ? Math.max(baseOpacity, 0.58)
              : baseOpacity;
      const largura = isSel || isHov ? 2.4 : conexaoAtiva ? 2.2 : ehTemp ? 1.6 : 1.4;
      const usarTracejado = (customizacao.estiloConexao === 'tracejada' && conexaoAtiva) || ehTemp;
      const precisaStreamSubtil = !conexaoAtiva && (isSel || isHov || customizacao.estiloConexao === 'pulso');

      lista.push({
        id: no.id,
        d,
        cor,
        op,
        largura,
        conexaoAtiva,
        precisaStreamSubtil,
        usarTracejado,
        ehTemp,
      });
    }
    return lista;
  }, [
    customizacao.estiloConexao,
    lateraisVisiveis,
    caminhosLaterais,
    selected?.id,
    hoveredId,
    orq?.id,
    estado.registro.ultimaVersaoRegras,
    swarmDoNo,
    baseOpacity,
  ]);

  const arestasSwarm = useMemo(() => {
    if (customizacao.modoSwarmTorre !== 'satelites' && customizacao.modoSwarmTorre !== 'arvore') {
      return [];
    }
    const lista: Array<{
      key: string;
      path: string;
      corWorker: string;
      ativo: boolean;
      hov: boolean;
      usarTracejado: boolean;
    }> = [];
    for (const { no, sw } of nosComSwarm) {
      for (const w of sw.workers) {
        if (w.estado === 'killed') continue;
        const key = `${no.id}:${w.id}`;
        const path = caminhosSwarm.get(key);
        if (!path) continue;
        const ativo = w.estado === 'working';
        const hov = hoveredWorkerId === key || hoveredId === no.id;
        lista.push({
          key,
          path,
          corWorker: corEstadoWorkerVar(w.estado),
          ativo,
          hov,
          usarTracejado: ativo && customizacao.estiloConexao === 'tracejada',
        });
      }
    }
    return lista;
  }, [nosComSwarm, caminhosSwarm, customizacao.modoSwarmTorre, customizacao.estiloConexao, hoveredWorkerId, hoveredId]);

  const temStreamSvg =
    animarConexoes &&
    (arestasLaterais.some(a => a.conexaoAtiva || a.precisaStreamSubtil || a.usarTracejado) ||
      arestasSwarm.some(a => a.ativo || a.hov || a.usarTracejado));
  const temOrbsGpu =
    animarConexoes && (arestasLaterais.some(a => a.conexaoAtiva) || arestasSwarm.some(a => a.ativo));

  const miniW = 168;
  const miniH = Math.round((mundoHReal / mundoWReal) * miniW);
  const viewX = Math.max(0, Math.min(mundoWReal, -pan.x / zoom));
  const viewY = Math.max(0, Math.min(mundoHReal, -pan.y / zoom));
  const viewW = Math.min(mundoWReal, canvasDim.width / zoom);
  const viewH = Math.min(mundoHReal, canvasDim.height / zoom);

  function navegarPeloMinimapa(clientX: number, clientY: number, rect: DOMRect) {
    const rx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    focarPonto(rx * mundoWReal, ry * mundoHReal, zoom);
  }

  function calcularProgressoGrupos(sw: SwarmEnxame): { feito: number; total: number; pct: number } {
    let feito = 0;
    let total = 0;
    for (const g of sw.grupos) {
      feito += g.feito;
      total += g.total;
    }
    return {
      feito,
      total,
      pct: total > 0 ? Math.round((feito / total) * 100) : 0,
    };
  }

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
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-v-subtle bg-v-surface/88 backdrop-blur text-[11px] shadow-lg">
              <button
                type="button"
                title="Focar Hub Central"
                onClick={() => focarPonto(hubPos.x, hubPos.y, 0.95)}
                className="vitral-focus inline-flex items-center gap-1.5 hover:text-v-accent transition-colors"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${runningCount > 0 ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`} />
                <span className="font-mono-vitral text-v-accent">{runningCount}/{nos.length}</span>
                <span className="text-v-muted">ativos</span>
              </button>

              <span className="text-v-dim">·</span>

              <button
                type="button"
                title="Abrir Esteira de Ordens"
                onClick={() => aoNavegar('ordens')}
                className="vitral-focus inline-flex items-center gap-1 hover:text-v-accent transition-colors"
              >
                <span className="font-mono-vitral text-v-ivory">{activeOrders}</span>
                <span className="text-v-muted">ORD</span>
              </button>

              {temporarios.length > 0 && (
                <>
                  <span className="text-v-dim">·</span>
                  <button
                    type="button"
                    title="Filtrar sessões temporárias"
                    onClick={() => setFiltroCanvas(f => (f === 'temporarias' ? 'todos' : 'temporarias'))}
                    className="vitral-focus inline-flex items-center gap-1 hover:opacity-90 transition-opacity"
                  >
                    <span className="font-mono-vitral" style={{ color: 'var(--v-temp)' }}>
                      {temporarios.length}
                    </span>
                    <span className="text-v-muted">temp</span>
                  </button>
                </>
              )}

              {swarmsExibidos.length > 0 && (
                <>
                  <span className="text-v-dim">·</span>
                  <button
                    type="button"
                    title="Abrir aba Swarm"
                    onClick={() => aoNavegar('swarm')}
                    className="vitral-focus inline-flex items-center gap-1 hover:text-v-accent transition-colors"
                  >
                    <span className="font-mono-vitral text-v-ok">{swarmWorking}/{swarmTotal}</span>
                    <span className="text-v-muted">{ehPreviaDemo ? 'Swarm (demo)' : 'Swarm'}</span>
                  </button>
                </>
              )}

              {subTotalGeral > 0 && (
                <>
                  <span className="text-v-dim">·</span>
                  <span
                    title="Subagentes ativos e recentes"
                    className="inline-flex items-center gap-1"
                  >
                    <span
                      className={`font-mono-vitral ${
                        subAtivosTotal > 0 ? 'text-v-ok' : 'text-[var(--v-temp)]'
                      }`}
                    >
                      {subAtivosTotal}/{subTotalGeral}
                    </span>
                    <span className="text-v-muted">SUB</span>
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={aoAbrirPerfisEsforco}
              className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-v-subtle hover:border-v-accent-dim bg-v-surface/88 backdrop-blur text-[11px] text-v-accent shadow-lg"
            >
              <span>Esforço</span>
              {estado.preferencias?.perfilEsforcoAtivo && (
                <span className="font-mono-vitral text-[10px] px-1.5 rounded bg-v-card text-v-muted">
                  {estado.preferencias.perfilEsforcoAtivo}
                </span>
              )}
            </button>

            {totalProjetos > 1 && aoVerTodosProjetos && (
              <button
                type="button"
                title="Ver todos os projetos na Torre Espacial (Alt+0)"
                onClick={aoVerTodosProjetos}
                className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-v-subtle hover:border-v-accent-dim bg-v-surface/88 backdrop-blur text-[11px] text-v-muted hover:text-v-accent shadow-lg transition-colors"
              >
                <span>Todos ({totalProjetos})</span>
              </button>
            )}

            {estado.alertas.length > 0 && (
              <div className="px-2.5 py-1 rounded-full border border-v-crimson bg-v-blood/80 backdrop-blur text-[11px] text-v-ivory font-mono-vitral">
                {estado.alertas.length} alerta(s)
              </div>
            )}
          </div>

          <div data-torre-popover="true" className="relative flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={alternarReplay}
              className={`vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border backdrop-blur text-[11px] shadow-lg transition-colors ${
                replayAberto
                  ? 'border-v-accent bg-v-elev text-v-accent font-medium'
                  : 'border-v-subtle bg-v-surface/88 text-v-muted hover:text-v-ivory hover:border-v-border'
              }`}
            >
              <span>⏱ Replay</span>
            </button>
            <div className="relative">
              <button
                type="button"
                aria-expanded={menuFiltroAberto}
                onClick={() => {
                  setMenuFiltroAberto(v => !v);
                  setMenuVisAberto(false);
                }}
                className={`vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border backdrop-blur text-[11px] shadow-lg transition-colors ${
                  filtroCanvas !== 'todos'
                    ? 'border-v-accent-dim bg-v-elev/95 text-v-accent font-medium'
                    : 'border-v-subtle bg-v-surface/88 text-v-muted hover:text-v-ivory hover:border-v-border'
                }`}
              >
                <span>
                  {filtroCanvas === 'todos'
                    ? 'Filtro'
                    : filtroCanvas === 'running'
                      ? 'Filtro: Só RUNNING'
                      : filtroCanvas === 'alertas'
                        ? 'Filtro: Alertas'
                        : filtroCanvas === 'sem-nucleos'
                          ? 'Filtro: Sem Núcleos'
                          : filtroCanvas === 'temporarias'
                            ? 'Filtro: Temporárias'
                            : 'Filtro: Só Fixas'}
                </span>
                <span className="text-[9px] text-v-dim">▾</span>
              </button>

              {menuFiltroAberto && (
                <div className="v-fade-slide absolute right-0 mt-1.5 w-48 rounded-lg border border-v-accent-dim bg-v-surface/98 backdrop-blur-md shadow-2xl p-1 z-30 text-xs">
                  {(
                    [
                      ['todos', 'Todos os nós'],
                      ['running', 'Só RUNNING'],
                      ['temporarias', 'Só Temporárias'],
                      ['sem-temporarias', 'Ocultar Temporárias'],
                      ['alertas', 'Somente Alertas'],
                      ['sem-nucleos', 'Ocultar Núcleos'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setFiltroCanvas(id);
                        setMenuFiltroAberto(false);
                      }}
                      className={`vitral-focus w-full text-left px-2.5 py-1.5 rounded flex items-center justify-between transition-colors ${
                        filtroCanvas === id
                          ? 'bg-v-elev text-v-accent font-medium'
                          : 'text-v-muted hover:text-v-ivory hover:bg-v-card'
                      }`}
                    >
                      <span>{label}</span>
                      {filtroCanvas === id && <span className="text-[10px]">●</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                aria-expanded={menuVisAberto}
                onClick={() => {
                  setMenuVisAberto(v => !v);
                  setMenuFiltroAberto(false);
                }}
                className={`vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border backdrop-blur text-[11px] shadow-lg transition-colors ${
                  menuVisAberto
                    ? 'border-v-accent-dim bg-v-elev/95 text-v-accent font-medium'
                    : 'border-v-subtle bg-v-surface/88 text-v-muted hover:text-v-ivory hover:border-v-border'
                }`}
              >
                <span>Visualização</span>
                <span className="text-[9px] text-v-dim">▾</span>
              </button>

              {menuVisAberto && (
                <div className="v-fade-slide absolute right-0 mt-1.5 w-72 rounded-xl border border-v-accent-dim bg-v-surface/98 backdrop-blur-md shadow-2xl p-3 space-y-3 z-30 text-xs">
                  <div className="space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-v-dim">Densidade dos cards</div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => aoAlterarCustomizacao({ modoCardHub: 'hover-expand', estiloConexao: 'hover' })}
                        className={`vitral-focus px-2 py-1 rounded border text-[11px] ${
                          customizacao.modoCardHub !== 'detalhado'
                            ? 'border-v-accent-dim bg-v-elev text-v-accent font-medium'
                            : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
                        }`}
                      >
                        Limpo (Hover)
                      </button>
                      <button
                        type="button"
                        onClick={() => aoAlterarCustomizacao({ modoCardHub: 'detalhado', estiloConexao: 'solida' })}
                        className={`vitral-focus px-2 py-1 rounded border text-[11px] ${
                          customizacao.modoCardHub === 'detalhado'
                            ? 'border-v-accent-dim bg-v-elev text-v-accent font-medium'
                            : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
                        }`}
                      >
                        Detalhado
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-v-dim">Layout do Hub</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['hub-lateral', 'Hub Lateral'],
                          ['orbital', 'Orbital'],
                          ['grade', 'Grade'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => aoAlterarCustomizacao({ layoutHub: id })}
                          className={`vitral-focus px-2 py-1 rounded border text-[11px] ${
                            customizacao.layoutHub === id
                              ? 'border-v-accent-dim bg-v-elev text-v-accent font-medium'
                              : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-v-dim">Swarm na Torre</span>
                      {swarmsDoProjeto.length === 0 && (
                        <button
                          type="button"
                          onClick={() => setPreviaSwarmAtiva(v => !v)}
                          className="vitral-focus text-[10px] text-v-accent hover:underline"
                        >
                          {previaSwarmAtiva ? 'Ocultar demo' : 'Prévia demo'}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {MODOS_SWARM_OPCOES.map(op => (
                        <button
                          key={op.id}
                          type="button"
                          onClick={() => aoAlterarCustomizacao({ modoSwarmTorre: op.id })}
                          className={`vitral-focus px-2 py-1 rounded border text-[11px] ${
                            customizacao.modoSwarmTorre === op.id
                              ? 'border-v-accent-dim bg-v-elev text-v-accent font-medium'
                              : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
                          }`}
                        >
                          {op.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-v-dim">Espaçamento</div>
                    <div className="grid grid-cols-3 gap-1">
                      {ESPACAMENTOS_OPCOES.map(op => (
                        <button
                          key={op.id}
                          type="button"
                          onClick={() => aoAlterarCustomizacao({ espacamentoHub: op.id })}
                          className={`vitral-focus px-2 py-1 rounded border text-[11px] ${
                            customizacao.espacamentoHub === op.id
                              ? 'border-v-accent-dim bg-v-elev text-v-accent font-medium'
                              : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
                          }`}
                        >
                          {op.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-v-dim">Conexões</div>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          ['hover', 'Hover'],
                          ['pulso', 'Pulso'],
                          ['solida', 'Sólida'],
                          ['oculta', 'Oculta'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => aoAlterarCustomizacao({ estiloConexao: id })}
                          className={`vitral-focus px-1.5 py-1 rounded border text-[11px] ${
                            customizacao.estiloConexao === id
                              ? 'border-v-accent-dim bg-v-elev text-v-accent font-medium'
                              : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-v-dim">Grafo Obsidian</span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await sincronizarObsidianApi(slugProjeto);
                            const ok = res.resultados?.some(r => r.sincronizado);
                            aoNotificar(
                              ok
                                ? 'Nota viva sincronizada no Obsidian'
                                : res.resultados?.[0]?.motivo || 'Sem vault Obsidian configurado',
                            );
                            aoAtualizar();
                          } catch (e) {
                            aoNotificar(`Erro ao sincronizar Obsidian: ${e instanceof Error ? e.message : String(e)}`);
                          }
                        }}
                        className="vitral-focus text-[10px] text-v-accent hover:underline"
                      >
                        ↻ Sync Obsidian
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {ESTILOS_GRAFO_OPCOES.map(op => (
                        <button
                          key={op.id}
                          type="button"
                          onClick={() => aoAlterarCustomizacao({ estiloGrafoTorre: op.id })}
                          className={`vitral-focus px-1.5 py-1 rounded border text-[11px] ${
                            customizacao.estiloGrafoTorre === op.id
                              ? 'border-v-accent-dim bg-v-elev text-v-accent font-medium'
                              : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
                          }`}
                        >
                          {op.label}
                        </button>
                      ))}
                    </div>
                    {customizacao.estiloGrafoTorre !== 'oculto' && (
                      <button
                        type="button"
                        onClick={() => setSoDocsRelacionados(v => !v)}
                        className={`vitral-focus w-full mt-1 px-2 py-1 rounded border text-[11px] flex items-center justify-between ${
                          soDocsRelacionados
                            ? 'border-v-ok/60 bg-v-ok/15 text-v-ok font-medium'
                            : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
                        }`}
                      >
                        <span>Só notas ligadas ao agente</span>
                        <span className="font-mono-vitral text-[10px]">{soDocsRelacionados ? 'On' : 'Off'}</span>
                      </button>
                    )}
                  </div>

                  <div className="pt-2 border-t border-v-subtle flex items-center justify-between">
                    <span className="text-[11px] text-v-muted">Minimapa no zoom</span>
                    <button
                      type="button"
                      onClick={() => aoAlterarCustomizacao({ mostrarMinimapa: !customizacao.mostrarMinimapa })}
                      className={`vitral-focus px-2.5 py-0.5 rounded-full border font-mono-vitral text-[10px] ${
                        customizacao.mostrarMinimapa
                          ? 'border-v-accent-dim bg-v-elev text-v-accent'
                          : 'border-v-border bg-v-card text-v-dim'
                      }`}
                    >
                      {customizacao.mostrarMinimapa ? 'Ativo' : 'Oculto'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div
          style={{
            width: `${mundoWReal}px`,
            height: `${mundoHReal}px`,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute top-0 left-0 will-change-transform"
        >
          <GrafoFundoTorre
            documentos={estado.grafoConhecimento ?? []}
            largura={mundoWReal}
            altura={mundoHReal}
            centroX={hubPos.x}
            centroY={hubPos.y}
            estilo={customizacao.estiloGrafoTorre}
            opacidade={customizacao.opacidadeGrafoTorre}
            interativo={customizacao.grafoTorreInterativo}
            docsDestacadosIds={docsDestacadosExecucao}
            focoAgente={focoAgenteGrafo}
            apenasRelacionados={soDocsRelacionados}
            aoAbrirDocumento={aoAbrirDocumento}
          />
          <svg
            width={mundoWReal}
            height={mundoHReal}
            viewBox={`0 0 ${mundoWReal} ${mundoHReal}`}
            className="absolute inset-0 pointer-events-none"
          >
            {widgets.mostrarRotulosCanvas &&
              (customizacao.layoutHub === 'hub-lateral' || customizacao.layoutHub === 'arco-organico') && (
              <>
                <text
                  x={hubTextoX.esq}
                  y={42}
                  textAnchor="middle"
                  fill="var(--v-dim)"
                  fontSize="13"
                  letterSpacing="2"
                >
                  TIMES DE ENTREGA (WORKTREES)
                </text>
                <text x={hubTextoX.hub} y={42} textAnchor="middle" fill="var(--v-gold)" fontSize="14" letterSpacing="3">
                  HUB CENTRAL
                </text>
                <text
                  x={hubTextoX.dir}
                  y={42}
                  textAnchor="middle"
                  fill="var(--v-dim)"
                  fontSize="13"
                  letterSpacing="2"
                >
                  NÚCLEOS ESPECIALIZADOS
                </text>
              </>
            )}

            {widgets.mostrarRotulosCanvas && tempTextoPos && temporariosVisiveis.length > 0 && (
              <text
                x={tempTextoPos.x}
                y={tempTextoPos.y}
                textAnchor="middle"
                fill="var(--v-temp)"
                fontSize="12"
                letterSpacing="2"
              >
                SESSÕES TEMPORÁRIAS · EFÊMERAS ({temporariosVisiveis.length})
              </text>
            )}

            {arestasLaterais.map(a => (
              <g key={`edge-base-${a.id}`}>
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

            {arestasSwarm.map(w => (
              <g key={`sw-base-${w.key}`}>
                {w.ativo && (
                  <path
                    d={w.path}
                    fill="none"
                    stroke={w.corWorker}
                    strokeWidth={5}
                    strokeOpacity={0.14}
                    strokeLinecap="round"
                  />
                )}
                <path
                  d={w.path}
                  fill="none"
                  stroke={w.corWorker}
                  strokeWidth={w.hov ? 2 : w.ativo ? 1.8 : 1.1}
                  strokeOpacity={w.hov ? 0.92 : w.ativo ? 0.72 : 0.35}
                />
              </g>
            ))}
          </svg>

          {temStreamSvg && (
            <svg
              width={mundoWReal}
              height={mundoHReal}
              viewBox={`0 0 ${mundoWReal} ${mundoHReal}`}
              shapeRendering="optimizeSpeed"
              style={{ contain: 'strict' }}
              className="absolute inset-0 pointer-events-none"
            >
              {arestasLaterais.map(a => {
                if (a.conexaoAtiva) {
                  return (
                    <path
                      key={`edge-flow-${a.id}`}
                      d={a.d}
                      fill="none"
                      stroke={a.cor}
                      strokeWidth={a.largura + 0.9}
                      strokeOpacity={0.96}
                      className={a.usarTracejado ? 'v-edge-active' : 'v-edge-stream'}
                    />
                  );
                }
                if (a.precisaStreamSubtil) {
                  return (
                    <path
                      key={`edge-sub-${a.id}`}
                      d={a.d}
                      fill="none"
                      stroke={a.cor}
                      strokeWidth={a.largura + 0.5}
                      strokeOpacity={a.op > baseOpacity ? 0.72 : 0.38}
                      className="v-edge-stream-subtle"
                    />
                  );
                }
                return null;
              })}

              {arestasSwarm.map(w => {
                if (w.ativo) {
                  return (
                    <path
                      key={`sw-flow-${w.key}`}
                      d={w.path}
                      fill="none"
                      stroke={w.corWorker}
                      strokeWidth={2.4}
                      strokeOpacity={0.95}
                      className={w.usarTracejado ? 'v-edge-active' : 'v-edge-stream-worker'}
                    />
                  );
                }
                if (w.hov) {
                  return (
                    <path
                      key={`sw-sub-${w.key}`}
                      d={w.path}
                      fill="none"
                      stroke={w.corWorker}
                      strokeWidth={1.8}
                      strokeOpacity={0.62}
                      className="v-edge-stream-subtle"
                    />
                  );
                }
                return null;
              })}
            </svg>
          )}

          {temOrbsGpu && (
            <div className="absolute inset-0 pointer-events-none" style={{ contain: 'layout style paint' }}>
              {arestasLaterais.map(a =>
                a.conexaoAtiva ? (
                  <span
                    key={`orb-${a.id}`}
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
              {arestasSwarm.map(w =>
                w.ativo ? (
                  <span
                    key={`sw-orb-${w.key}`}
                    className="v-edge-orb v-edge-orb-worker"
                    style={{
                      offsetPath: `path("${w.path}")`,
                      backgroundColor: '#ffffff',
                      border: `1.4px solid ${w.corWorker}`,
                      boxShadow: `0 0 6px 1.5px ${w.corWorker}`,
                    }}
                  />
                ) : null,
              )}
            </div>
          )}

          {orq &&
            (() => {
              const p = posicoes.get(orq.id) ?? hubPos;
              const isSel = selected?.id === orq.id;
              const isRun = orq.estado === 'RUNNING';
              const swHub = swarmDoNo(orq);
              const swHubW = swHub ? swHub.workers.filter(w => w.estado === 'working').length : 0;
              const swHubT = swHub ? swHub.workers.filter(w => w.estado !== 'killed').length : 0;
              const { ativos: subHubAtivos, total: subHubTotal, lista: subsHub } = contarSubagentes(
                orq,
                filtroSubagentes,
                agoraSubMs,
              );
              const hubDesync = orq.syncRegras !== estado.registro.ultimaVersaoRegras;
              const emCluster = Boolean(swHub && customizacao.modoSwarmTorre === 'cluster');
              const expandido =
                customizacao.modoCardHub === 'detalhado' ||
                (customizacao.modoCardHub === 'hover-expand' && (hoveredId === orq.id || isSel));
              const mostrarGradeSwHub = expandido || swHubW > 0 || customizacao.modoCardHub === 'detalhado';
              const modoCircularCompactoHub = ehCircularCompacto && !expandido && !emCluster;
              const dimHub = ehAnel ? 68 : 72;

              const cardEl = (
                <div
                  key={emCluster ? `card-${orq.id}` : orq.id}
                  data-vitral-node="true"
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedId(orq.id);
                    setSelectedSubId(null);
                    setInspetorAberto(true);
                  }}
                  onDoubleClick={() => focarPonto(p.x, p.y, 1.05)}
                  onMouseEnter={() => setHoveredId(orq.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      setSelectedId(orq.id);
                      setSelectedSubId(null);
                      setInspetorAberto(true);
                    }
                  }}
                  style={
                    emCluster
                      ? undefined
                      : {
                          width: modoCircularCompactoHub ? `${dimHub}px` : `${HUB_W}px`,
                          height: modoCircularCompactoHub ? `${dimHub}px` : undefined,
                          left: `${p.x}px`,
                          top: `${p.y}px`,
                          transform: 'translate(-50%, -50%)',
                        }
                  }
                  className={`v-node-shell ${expandido ? 'v-node-expanded' : ''} ${subHubTotal > 0 ? 'v-node-has-sub' : ''} vitral-focus border-2 cursor-pointer transition-all ${
                    modoCircularCompactoHub ? 'flex items-center justify-center p-0 overflow-visible' : 'rounded-xl p-4'
                  } ${
                    emCluster ? 'relative w-full' : 'absolute'
                  } ${
                    hoveredId === orq.id
                      ? 'bg-v-elev/95 border-v-accent z-30'
                      : isSel
                        ? 'bg-v-elev/95 border-v-accent z-20'
                        : ehAnel && !expandido && !emCluster
                          ? isRun
                            ? 'bg-transparent border-v-ok z-10'
                            : 'bg-transparent border-v-accent z-10'
                          : isRun
                            ? 'bg-v-card/90 border-v-ok z-10'
                            : 'bg-v-card/90 border-v-accent-dim z-10'
                  }`}
                >
                  {modoCircularCompactoHub ? (
                    <>
                      {ehAnel ? (
                        <span
                          className={`w-9 h-9 rounded-full border flex items-center justify-center ${
                            isRun ? 'border-v-ok/70' : 'border-v-accent/70'
                          }`}
                        >
                          <span className={`w-2.5 h-2.5 rounded-full ${isRun ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`} />
                        </span>
                      ) : (
                        <span
                          className={`w-4 h-4 rounded-full ${isRun ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`}
                          style={{
                            boxShadow: isRun ? '0 0 20px var(--v-ok)' : '0 0 20px var(--v-gold)',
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
                      <span className="absolute top-full mt-2 left-1/2 -translate-x-1/2 whitespace-nowrap font-serif-vitral text-sm text-v-accent tracking-wider drop-shadow pointer-events-none">
                        {orq.nome}
                      </span>
                    </>
                  ) : (
                    <>
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-v-subtle">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`w-3 h-3 rounded-full shrink-0 ${isRun ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`} />
                      <span className="font-serif-vitral text-base text-v-accent tracking-wider truncate">
                        {orq.nome}
                      </span>
                    </div>
                    <span
                      className={`font-mono-vitral text-xs px-2 py-0.5 rounded-full border ${
                        isRun
                          ? 'text-v-ok border-v-ok/50 bg-v-ok/10'
                          : 'text-v-accent border-v-accent-dim bg-v-surface'
                      }`}
                    >
                      {orq.estado}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2 font-mono-vitral text-xs text-v-muted">
                    <span className="truncate">
                      {orq.modelo}
                      {orq.divergenciaModelo && orq.modeloDetectado && (
                        <span className="text-[10px] text-v-err ml-1">(real: {orq.modeloDetectado})</span>
                      )}
                    </span>
                    {(expandido || hubDesync) && (
                      <span className={`shrink-0 ${hubDesync ? 'text-v-err' : 'text-v-dim'}`}>
                        {orq.syncRegras} · {formatarHoraCurta(orq.ultimaAtividade)}
                      </span>
                    )}
                  </div>

                  {swHub && customizacao.modoSwarmTorre === 'colmeia' && (
                    <div className="mt-2 pt-2 border-t border-v-subtle space-y-1.5">
                      {mostrarGradeSwHub ? (
                        <>
                          <div className="flex items-center justify-between text-[11px] font-mono-vitral">
                            <span className="text-v-accent">Swarm ({swHubW}/{swHubT})</span>
                            <span className="text-v-dim">{calcularProgressoGrupos(swHub).pct}% grupos</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            {swHub.workers
                              .filter(w => w.estado !== 'killed')
                              .map(w => (
                                <button
                                  key={`hub-col-${w.id}`}
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    selecionarWorkerNaTorre(orq.id, w.id);
                                  }}
                                  className="vitral-focus flex items-center gap-1.5 px-2 py-1 rounded border border-v-border bg-v-surface hover:border-v-accent-dim text-[11px] font-mono-vitral text-v-ivory truncate"
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${classeDotWorker(w.estado)}`} />
                                  <span className="truncate">@{w.id}</span>
                                </button>
                              ))}
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-vitral text-[11px] text-v-dim">
                            Swarm {swHubW}/{swHubT}
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap justify-end">
                            {swHub.workers
                              .filter(w => w.estado !== 'killed')
                              .map(w => (
                                <button
                                  key={`hub-led-${w.id}`}
                                  type="button"
                                  title={`@${w.id} · ${w.estado}`}
                                  onClick={e => {
                                    e.stopPropagation();
                                    selecionarWorkerNaTorre(orq.id, w.id);
                                  }}
                                  className="vitral-focus p-0.5 rounded-full hover:scale-125 transition-transform"
                                >
                                  <span className={`block w-2 h-2 rounded-full ${classeDotWorker(w.estado)}`} />
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {subHubTotal > 0 && (
                    <div className="mt-2 pt-2 border-t border-v-subtle space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono-vitral">
                        <span className={subHubAtivos > 0 ? 'text-v-ok' : 'text-[var(--v-temp)]'}>
                          SUB {subHubAtivos}/{subHubTotal}
                        </span>
                        <div className="flex items-center gap-1">
                          {subsHub.map(sub => (
                            <button
                              key={`hub-sub-dot-${sub.conversationId}`}
                              type="button"
                              title={`${sub.nome} · ${sub.estado}${sub.modelo ? ` · ${sub.modelo}` : ''}`}
                              onClick={e => {
                                e.stopPropagation();
                                selecionarSubagenteNaTorre(orq.id, sub.conversationId);
                              }}
                              className="vitral-focus p-0.5 rounded-full hover:scale-125 transition-transform"
                            >
                              <span className={`block w-1.5 h-1.5 rounded-full ${classeDotSubagente(sub.estado)}`} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {subsHub.map(sub => {
                          const rodandoSub = sub.estado === 'RUNNING';
                          const selSub = selectedSubId === sub.conversationId && isSel;
                          return (
                            <button
                              key={`hub-sub-${sub.conversationId}`}
                              type="button"
                              title={`${sub.nome} · ${sub.tipoAgente}${sub.modelo ? ` · ${sub.modelo}` : ''}`}
                              onClick={e => {
                                e.stopPropagation();
                                selecionarSubagenteNaTorre(orq.id, sub.conversationId);
                              }}
                              style={
                                rodandoSub && !selSub
                                  ? { boxShadow: '0 0 10px rgba(74, 222, 128, 0.22)' }
                                  : undefined
                              }
                              className={`vitral-focus flex items-center justify-between gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono-vitral transition-colors min-w-0 ${
                                selSub
                                  ? 'border-v-accent bg-v-elev text-v-ivory'
                                  : rodandoSub
                                    ? 'border-v-ok/60 bg-v-ok/10 text-v-ivory hover:border-v-ok'
                                    : 'border-[var(--v-temp-border)] bg-[var(--v-temp-bg)] text-v-soft hover:border-[var(--v-temp)]'
                              }`}
                            >
                              <span className="flex items-center gap-1 min-w-0">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${classeDotSubagente(sub.estado)}`} />
                                <span className="truncate">{sub.nome}</span>
                              </span>
                              <span
                                className={`text-[9px] shrink-0 ${
                                  rodandoSub ? 'text-v-ok' : 'text-[var(--v-temp)]'
                                }`}
                              >
                                {rodandoSub ? 'ON' : 'IDLE'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className={`v-expand-grid ${expandido ? 'v-expand-grid-open' : ''}`}>
                    <div className="overflow-hidden">
                      <div className="mt-2.5 space-y-2 text-xs">
                        <p className="text-v-ivory line-clamp-2 leading-relaxed">
                          {orq.atividadeAtual || orq.resumo || 'Coordenação estratégica ativa'}
                        </p>
                        {orq.tokens && (
                          <div className="flex items-center justify-between pt-1.5 border-t border-v-subtle font-mono-vitral text-[11px]">
                            <span className="text-v-accent">
                              Hoje: {formatarTokensCurtos(orq.tokens.entradaHoje)} in /{' '}
                              {formatarTokensCurtos(orq.tokens.saidaHoje)} out
                            </span>
                            <span className="text-v-ok">{orq.tokens.taxaCachePct}% cache</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                    </>
                  )}
                </div>
              );

              if (!emCluster || !swHub) return cardEl;

              const prog = calcularProgressoGrupos(swHub);
              const vivos = swHub.workers.filter(w => w.estado !== 'killed');
              const ultMsg = swHub.quadro[swHub.quadro.length - 1];
              return (
                <div
                  key={`cluster-${orq.id}`}
                  data-vitral-node="true"
                  style={{
                    width: `${HUB_W + CLUSTER_PAD_X * 2}px`,
                    left: `${p.x}px`,
                    top: `${p.y}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`absolute rounded-2xl border border-dashed border-v-accent-dim/75 bg-v-surface/92 p-3 flex flex-col gap-2.5 shadow-2xl ${
                    hoveredId === orq.id ? 'z-30' : 'z-10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-serif-vitral text-v-accent truncate">{swHub.titulo}</span>
                    <span className="font-mono-vitral text-v-ok shrink-0">
                      {swHubW}/{vivos.length} ativos · {prog.pct}%
                    </span>
                  </div>
                  {cardEl}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1">
                      {vivos.map(w => (
                        <button
                          key={`cl-w-${orq.id}-${w.id}`}
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            selecionarWorkerNaTorre(orq.id, w.id);
                          }}
                          className="vitral-focus inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-v-border bg-v-card hover:border-v-accent-dim text-[11px] font-mono-vitral text-v-ivory"
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${classeDotWorker(w.estado)}`} />
                          <span>@{w.id}</span>
                        </button>
                      ))}
                    </div>
                    {ultMsg && (
                      <div className="text-[11px] text-v-muted truncate border-t border-v-subtle pt-1">
                        <span className="font-mono-vitral text-v-accent">{ultMsg.de}</span>{' '}
                        <span className="text-v-dim">→ {ultMsg.para}:</span> {ultMsg.texto}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

          {lateraisVisiveis.map(no => {
            const p = posicoes.get(no.id);
            if (!p) return null;
            const ehTemp = ehNoTemporario(no);
            const isSel = selected?.id === no.id;
            const isRun = no.estado === 'RUNNING';
            const desync = !ehTemp && no.syncRegras !== estado.registro.ultimaVersaoRegras;
            const hasAlert = no.estado === 'BLOCKED' || desync;
            const sw = swarmDoNo(no);
            const swW = sw ? sw.workers.filter(w => w.estado === 'working').length : 0;
            const swT = sw ? sw.workers.filter(w => w.estado !== 'killed').length : 0;
            const { ativos: subNoAtivos, total: subNoTotal, lista: subsNo } = contarSubagentes(
              no,
              filtroSubagentes,
              agoraSubMs,
            );
            const emCluster = Boolean(sw && customizacao.modoSwarmTorre === 'cluster');
            const dimmed = hoveredId && hoveredId !== no.id && hoveredId !== orq?.id;
            const expandido =
              customizacao.modoCardHub === 'detalhado' ||
              (customizacao.modoCardHub === 'hover-expand' && (hoveredId === no.id || isSel));
            const mostrarGradeSw = expandido || swW > 0 || customizacao.modoCardHub === 'detalhado';
            const modoCircularCompacto = ehCircularCompacto && !expandido && !emCluster;
            const dimLat = ehAnel ? 46 : 48;

            const cardEl = (
              <div
                key={emCluster ? `card-${no.id}` : no.id}
                data-vitral-node="true"
                role="button"
                tabIndex={0}
                onClick={() => {
                  setSelectedId(no.id);
                  setSelectedSubId(null);
                  setInspetorAberto(true);
                }}
                onDoubleClick={() => focarPonto(p.x, p.y, 1.08)}
                onMouseEnter={() => setHoveredId(no.id)}
                onMouseLeave={() => setHoveredId(null)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setSelectedId(no.id);
                    setSelectedSubId(null);
                    setInspetorAberto(true);
                  }
                }}
                style={
                  emCluster
                    ? { opacity: dimmed ? 0.52 : 1 }
                    : {
                        width: modoCircularCompacto ? `${dimLat}px` : `${CARD_W}px`,
                        height: modoCircularCompacto ? `${dimLat}px` : undefined,
                        left: `${p.x}px`,
                        top: `${p.y}px`,
                        transform: 'translate(-50%, -50%)',
                        opacity: dimmed ? 0.52 : 1,
                      }
                }
                className={`v-node-shell v-node-lateral ${expandido ? 'v-node-expanded' : ''} ${subNoTotal > 0 ? 'v-node-has-sub' : ''} vitral-focus border cursor-pointer transition-all ${
                  modoCircularCompacto ? 'flex items-center justify-center p-0 overflow-visible border-2' : 'rounded-lg p-3.5'
                } ${
                  emCluster ? 'relative w-full' : 'absolute'
                } ${ehTemp ? 'v-card-temp' : ''} ${
                  hoveredId === no.id
                    ? 'bg-v-elev/95 border-v-accent-dim z-30'
                    : isSel
                      ? 'bg-v-elev/95 border-v-accent z-20'
                      : hasAlert
                        ? ehAnel && !expandido && !emCluster
                          ? 'bg-transparent border-v-crimson z-10'
                          : 'bg-v-card/90 border-v-crimson z-10'
                        : isRun
                          ? ehAnel && !expandido && !emCluster
                            ? ehTemp
                              ? 'bg-transparent border-[var(--v-temp)] z-10'
                              : 'bg-transparent border-v-ok z-10'
                            : ehTemp
                              ? 'bg-v-card/90 border-[var(--v-temp)] z-10'
                              : 'bg-v-card/90 border-v-ok/80 z-10'
                          : ehAnel && !expandido && !emCluster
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
                        className={`w-6 h-6 rounded-full border flex items-center justify-center ${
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
                            ? '0 0 14px var(--v-ok)'
                            : hasAlert
                              ? '0 0 14px var(--v-err)'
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
                    <span className="absolute top-full mt-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-medium text-v-ivory/90 drop-shadow pointer-events-none">
                      {no.nome}
                    </span>
                  </>
                ) : (
                  <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {ehTemp ? (
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 v-dot-temp flex items-center justify-center ${
                          isRun ? 'v-pulse-dot' : ''
                        }`}
                      >
                        {isRun && <span className="w-1 h-1 rounded-full bg-v-ok" />}
                      </span>
                    ) : (
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          isRun ? 'bg-v-ok v-pulse-dot' : hasAlert ? 'bg-v-err' : 'bg-v-accent'
                        }`}
                      />
                    )}
                    <span className="font-semibold text-sm text-v-ivory truncate">{no.nome}</span>
                    {ehTemp && (
                      <span className="v-badge-temp font-mono-vitral text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded shrink-0">
                        TEMP
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 font-mono-vitral text-[11px]">
                    <span
                      className={isRun ? 'text-v-ok' : hasAlert ? 'text-v-err' : 'text-v-dim'}
                      style={ehTemp && !isRun && !hasAlert ? { color: 'var(--v-temp)' } : undefined}
                    >
                      {no.estado}
                    </span>
                    {expandido && (
                      <span className="text-v-dim">· {formatarHoraCurta(no.ultimaAtividade)}</span>
                    )}
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 font-mono-vitral text-[11px] text-v-muted">
                  <span className="truncate">
                    {no.modelo}
                    {no.divergenciaModelo && no.modeloDetectado && (
                      <span className="text-[10px] text-v-err ml-1">(real: {no.modeloDetectado})</span>
                    )}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {no.ordemAtual && (
                      <span className="px-1.5 py-0.5 rounded bg-v-bg border border-v-border text-v-accent">
                        {no.ordemAtual}
                      </span>
                    )}
                    {ehTemp ? (
                      <span className="text-[10px] font-mono-vitral" style={{ color: 'var(--v-temp)' }}>
                        efêmera
                      </span>
                    ) : (
                      (desync || expandido) && (
                        <span className={desync ? 'text-v-err' : 'text-v-ok'}>{no.syncRegras}</span>
                      )
                    )}
                  </div>
                </div>

                {sw && customizacao.modoSwarmTorre === 'colmeia' && (
                  <div className="mt-2 pt-2 border-t border-v-subtle space-y-1.5">
                    {mostrarGradeSw ? (
                      <>
                        <div className="flex items-center justify-between text-[11px] font-mono-vitral">
                          <span className="text-v-ok">SW {swW}/{swT}</span>
                          <span className="text-v-dim">{calcularProgressoGrupos(sw).pct}% grupos</span>
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          {sw.workers
                            .filter(w => w.estado !== 'killed')
                            .map(w => (
                              <button
                                key={`col-${no.id}-${w.id}`}
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  selecionarWorkerNaTorre(no.id, w.id);
                                }}
                                className="vitral-focus flex items-center gap-1.5 px-2 py-0.5 rounded border border-v-border bg-v-surface hover:border-v-accent-dim text-[11px] font-mono-vitral text-v-ivory truncate"
                              >
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${classeDotWorker(w.estado)}`} />
                                <span className="truncate">@{w.id}</span>
                              </button>
                            ))}
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-vitral text-[11px] text-v-dim">SW {swW}/{swT}</span>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          {sw.workers
                            .filter(w => w.estado !== 'killed')
                            .map(w => (
                              <button
                                key={`led-${no.id}-${w.id}`}
                                type="button"
                                title={`@${w.id} · ${w.estado}`}
                                onClick={e => {
                                  e.stopPropagation();
                                  selecionarWorkerNaTorre(no.id, w.id);
                                }}
                                className="vitral-focus p-0.5 rounded-full hover:scale-125 transition-transform"
                              >
                                <span className={`block w-2 h-2 rounded-full ${classeDotWorker(w.estado)}`} />
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {subNoTotal > 0 && (
                  <div className="mt-2 pt-2 border-t border-v-subtle space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono-vitral">
                      <span className={subNoAtivos > 0 ? 'text-v-ok' : 'text-[var(--v-temp)]'}>
                        SUB {subNoAtivos}/{subNoTotal}
                      </span>
                      <div className="flex items-center gap-1">
                        {subsNo.map(sub => (
                          <button
                            key={`sub-dot-${no.id}-${sub.conversationId}`}
                            type="button"
                            title={`${sub.nome} · ${sub.estado}${sub.modelo ? ` · ${sub.modelo}` : ''}`}
                            onClick={e => {
                              e.stopPropagation();
                              selecionarSubagenteNaTorre(no.id, sub.conversationId);
                            }}
                            className="vitral-focus p-0.5 rounded-full hover:scale-125 transition-transform"
                          >
                            <span className={`block w-1.5 h-1.5 rounded-full ${classeDotSubagente(sub.estado)}`} />
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {subsNo.map(sub => {
                        const rodandoSub = sub.estado === 'RUNNING';
                        const selSub = selectedSubId === sub.conversationId && isSel;
                        return (
                          <button
                            key={`sub-${no.id}-${sub.conversationId}`}
                            type="button"
                            title={`${sub.nome} · ${sub.tipoAgente}${sub.modelo ? ` · ${sub.modelo}` : ''}`}
                            onClick={e => {
                              e.stopPropagation();
                              selecionarSubagenteNaTorre(no.id, sub.conversationId);
                            }}
                            style={
                              rodandoSub && !selSub
                                ? { boxShadow: '0 0 10px rgba(74, 222, 128, 0.22)' }
                                : undefined
                            }
                            className={`vitral-focus flex items-center justify-between gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono-vitral transition-colors min-w-0 ${
                              selSub
                                ? 'border-v-accent bg-v-elev text-v-ivory'
                                : rodandoSub
                                  ? 'border-v-ok/60 bg-v-ok/10 text-v-ivory hover:border-v-ok'
                                  : 'border-[var(--v-temp-border)] bg-[var(--v-temp-bg)] text-v-soft hover:border-[var(--v-temp)]'
                            }`}
                          >
                            <span className="flex items-center gap-1 min-w-0">
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${classeDotSubagente(sub.estado)}`} />
                              <span className="truncate">{sub.nome}</span>
                            </span>
                            <span
                              className={`text-[9px] shrink-0 ${
                                rodandoSub ? 'text-v-ok' : 'text-[var(--v-temp)]'
                              }`}
                            >
                              {rodandoSub ? 'ON' : 'IDLE'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className={`v-expand-grid ${expandido ? 'v-expand-grid-open' : ''}`}>
                  <div className="overflow-hidden">
                    <p className="mt-2 text-xs text-v-soft line-clamp-2 leading-relaxed">
                      {no.atividadeAtual || no.resumo || no.faseAtual || 'Ocioso'}
                    </p>

                    {(no.tokens || (sw && customizacao.modoSwarmTorre !== 'colmeia' && customizacao.modoSwarmTorre !== 'cluster')) && (
                      <div className="mt-2.5 pt-2 border-t border-v-subtle flex items-center justify-between gap-2 font-mono-vitral text-[11px]">
                        {no.tokens ? (
                          <span className="text-v-dim truncate">
                            {formatarTokensCurtos(no.tokens.entradaHoje + no.tokens.saidaHoje)} hj ·{' '}
                            {no.tokens.taxaCachePct}% cache
                          </span>
                        ) : (
                          <span />
                        )}
                        {sw && customizacao.modoSwarmTorre !== 'colmeia' && customizacao.modoSwarmTorre !== 'cluster' && (
                          <span className="px-1.5 py-0.5 rounded bg-v-surface border border-v-accent-dim/70 text-v-ok shrink-0">
                            SW {swW}/{swT}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                  </>
                )}
              </div>
            );

            if (!emCluster || !sw) return cardEl;

            const prog = calcularProgressoGrupos(sw);
            const vivos = sw.workers.filter(w => w.estado !== 'killed');
            const ultMsg = sw.quadro[sw.quadro.length - 1];
            return (
              <div
                key={`cluster-${no.id}`}
                data-vitral-node="true"
                style={{
                  width: `${CARD_W + CLUSTER_PAD_X * 2}px`,
                  left: `${p.x}px`,
                  top: `${p.y}px`,
                  transform: 'translate(-50%, -50%)',
                  opacity: dimmed ? 0.52 : 1,
                }}
                className={`absolute rounded-2xl border border-dashed border-v-accent-dim/75 bg-v-surface/92 p-3 flex flex-col gap-2.5 shadow-2xl ${
                  hoveredId === no.id ? 'z-30' : 'z-10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-serif-vitral text-v-accent truncate">{sw.titulo}</span>
                  <span className="font-mono-vitral text-v-ok shrink-0">
                    {swW}/{vivos.length} ativos · {prog.pct}%
                  </span>
                </div>
                {cardEl}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap gap-1">
                    {vivos.map(w => (
                      <button
                        key={`cl-w-${no.id}-${w.id}`}
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          selecionarWorkerNaTorre(no.id, w.id);
                        }}
                        className="vitral-focus inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-v-border bg-v-card hover:border-v-accent-dim text-[11px] font-mono-vitral text-v-ivory"
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${classeDotWorker(w.estado)}`} />
                        <span>@{w.id}</span>
                      </button>
                    ))}
                  </div>
                  {ultMsg && (
                    <div className="text-[11px] text-v-muted truncate border-t border-v-subtle pt-1">
                      <span className="font-mono-vitral text-v-accent">{ultMsg.de}</span>{' '}
                      <span className="text-v-dim">→ {ultMsg.para}:</span> {ultMsg.texto}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {customizacao.modoSwarmTorre === 'satelites' &&
            nosComSwarm.map(({ no, sw, workersPos }) =>
              sw.workers
                .filter(w => w.estado !== 'killed')
                .map(w => {
                  const pw = workersPos.get(w.id);
                  if (!pw) return null;
                  const key = `${no.id}:${w.id}`;
                  const ativo = w.estado === 'working';
                  const selW = selectedWorkerKey?.noId === no.id && selectedWorkerKey?.workerId === w.id;
                  return (
                    <button
                      key={`sat-${key}`}
                      type="button"
                      data-vitral-node="true"
                      title={`${w.papel} · ${w.modeloCurto || w.modelo} · ${w.foco || w.estado}`}
                      onClick={e => {
                        e.stopPropagation();
                        selecionarWorkerNaTorre(no.id, w.id);
                      }}
                      onMouseEnter={() => setHoveredWorkerId(key)}
                      onMouseLeave={() => setHoveredWorkerId(null)}
                      style={{
                        width: `${SATELITE_W}px`,
                        left: `${pw.x}px`,
                        top: `${pw.y}px`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className={`vitral-focus absolute rounded-full px-2.5 py-1.5 border text-left shadow-lg transition-all ${
                        selW
                          ? 'bg-v-elev border-v-accent z-30'
                          : ativo
                            ? 'bg-v-card/95 border-v-ok/80 hover:border-v-accent z-20'
                            : 'bg-v-surface/95 border-v-border hover:border-v-accent-dim z-20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 font-mono-vitral text-[11px]">
                        <span className="flex items-center gap-1.5 min-w-0 text-v-ivory">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${classeDotWorker(w.estado)}`} />
                          <span className="truncate">@{w.id}</span>
                        </span>
                        <span className="text-[10px] text-v-dim shrink-0">{w.estado === 'working' ? 'ON' : w.estado === 'waiting' ? 'ESP' : 'OFF'}</span>
                      </div>
                    </button>
                  );
                }),
            )}

          {customizacao.modoSwarmTorre === 'arvore' &&
            nosComSwarm.map(({ no, sw, workersPos }) =>
              sw.workers
                .filter(w => w.estado !== 'killed')
                .map(w => {
                  const pw = workersPos.get(w.id);
                  if (!pw) return null;
                  const key = `${no.id}:${w.id}`;
                  const ativo = w.estado === 'working';
                  const selW = selectedWorkerKey?.noId === no.id && selectedWorkerKey?.workerId === w.id;
                  return (
                    <button
                      key={`tree-${key}`}
                      type="button"
                      data-vitral-node="true"
                      onClick={e => {
                        e.stopPropagation();
                        selecionarWorkerNaTorre(no.id, w.id);
                      }}
                      onMouseEnter={() => setHoveredWorkerId(key)}
                      onMouseLeave={() => setHoveredWorkerId(null)}
                      style={{
                        width: `${ARVORE_W}px`,
                        left: `${pw.x}px`,
                        top: `${pw.y}px`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className={`vitral-focus absolute rounded-lg px-2.5 py-1.5 border text-left shadow-lg transition-all ${
                        selW
                          ? 'bg-v-elev border-v-accent z-30'
                          : ativo
                            ? 'bg-v-card/95 border-v-ok/70 hover:border-v-accent z-20'
                            : 'bg-v-surface/95 border-v-subtle hover:border-v-accent-dim z-20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 text-[11px] font-mono-vitral">
                        <span className="flex items-center gap-1.5 min-w-0 text-v-ivory font-medium">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${classeDotWorker(w.estado)}`} />
                          <span className="truncate">@{w.id}</span>
                        </span>
                        <span className="text-[10px] text-v-dim shrink-0">{w.modeloCurto || w.modelo}</span>
                      </div>
                      <div className="text-[10px] text-v-muted truncate mt-0.5">
                        {w.foco || w.papel}
                      </div>
                    </button>
                  );
                }),
            )}
        </div>

        {customizacao.modoSwarmTorre === 'faixa-viva' && swarmsExibidos.length > 0 && (
          <div
            data-vitral-node="true"
            className="v-fade-slide absolute bottom-16 left-3 z-20 max-w-xl w-[calc(100%-24px)] rounded-xl border border-v-accent-dim/75 bg-v-surface/92 backdrop-blur-md shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-3.5 py-2 border-b border-v-subtle bg-v-card flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-v-ok v-pulse-dot shrink-0" />
                <span className="font-serif-vitral text-v-accent truncate">
                  Painel Swarm Ao Vivo ({swarmWorking}/{swarmTotal} ativos)
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => aoNavegar('swarm')}
                  className="vitral-focus px-2 py-0.5 rounded border border-v-border text-[11px] text-v-muted hover:text-v-accent"
                >
                  Aba Swarm →
                </button>
                <button
                  type="button"
                  onClick={() => setHudSwarmRecolhido(v => !v)}
                  className="vitral-focus px-2 py-0.5 rounded border border-v-border text-[11px] text-v-muted"
                >
                  {hudSwarmRecolhido ? 'Expandir' : 'Recolher'}
                </button>
              </div>
            </div>

            {!hudSwarmRecolhido && (
              <div className="p-3 space-y-2.5 max-h-56 overflow-y-auto vitral-scroll">
                {swarmsExibidos.map(sw => {
                  const noPai =
                    nos.find(
                      n =>
                        (n.swarmId && sw.id === n.swarmId) ||
                        (n.conversationId && sw.id === n.conversationId) ||
                        sw.timeIdVinculado === n.id,
                    ) ?? orq;
                  const prog = calcularProgressoGrupos(sw);
                  return (
                    <div key={`hud-${sw.id}`} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-v-ivory truncate">{sw.titulo}</span>
                        <span className="font-mono-vitral text-[11px] text-v-ok shrink-0">
                          {prog.feito}/{prog.total} ({prog.pct}%)
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {sw.workers
                          .filter(w => w.estado !== 'killed')
                          .map(w => (
                            <button
                              key={`hud-w-${w.id}`}
                              type="button"
                              onClick={() => noPai && selecionarWorkerNaTorre(noPai.id, w.id)}
                              className="vitral-focus inline-flex items-center gap-1.5 px-2 py-1 rounded border border-v-border bg-v-card hover:border-v-accent-dim text-[11px] font-mono-vitral text-v-ivory"
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${classeDotWorker(w.estado)}`} />
                              <span>@{w.id}</span>
                              <span className="text-v-dim">{w.modeloCurto || w.modelo}</span>
                            </button>
                          ))}
                      </div>
                      {sw.quadro.length > 0 && (
                        <div className="space-y-0.5 pt-1 border-t border-v-subtle text-[11px]">
                          {sw.quadro.slice(-2).map(m => (
                            <div key={m.id} className="truncate text-v-muted">
                              <span className="font-mono-vitral text-v-accent">{m.de}</span>{' '}
                              <span className="text-v-dim">→ {m.para}:</span> {m.texto}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {replayAberto && (
          <div className="v-fade-slide absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(640px,calc(100vw-260px))] rounded-xl border border-v-accent-dim bg-v-surface/95 backdrop-blur-md shadow-2xl px-3.5 py-2.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setReplayTocando(v => !v)}
                  disabled={replayEventos.length === 0}
                  className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev text-v-accent font-medium disabled:opacity-40"
                >
                  {replayTocando ? '⏸ Pausar' : '▶ Reproduzir'}
                </button>
                <button
                  type="button"
                  disabled={replayIndice <= 0}
                  onClick={() => {
                    setReplayTocando(false);
                    setReplayIndice(i => Math.max(0, i - 1));
                  }}
                  className="vitral-focus px-2 py-1 rounded border border-v-border bg-v-card text-v-muted disabled:opacity-40"
                >
                  ◀
                </button>
                <button
                  type="button"
                  disabled={replayIndice >= replayEventos.length - 1}
                  onClick={() => {
                    setReplayTocando(false);
                    setReplayIndice(i => Math.min(replayEventos.length - 1, i + 1));
                  }}
                  className="vitral-focus px-2 py-1 rounded border border-v-border bg-v-card text-v-muted disabled:opacity-40"
                >
                  ▶
                </button>
                {([1, 2, 4] as const).map(vel => (
                  <button
                    key={vel}
                    type="button"
                    onClick={() => setReplayVelocidade(vel)}
                    className={`vitral-focus px-1.5 py-0.5 rounded border font-mono-vitral text-[10px] ${
                      replayVelocidade === vel
                        ? 'border-v-accent-dim bg-v-elev text-v-accent'
                        : 'border-v-border text-v-dim'
                    }`}
                  >
                    {vel}x
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono-vitral text-[11px] text-v-dim">
                  {replayEventos.length > 0 ? `${replayIndice + 1}/${replayEventos.length}` : '0/0'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setReplayAberto(false);
                    setReplayTocando(false);
                  }}
                  className="vitral-focus px-2 py-0.5 rounded border border-v-border text-v-muted hover:text-v-ivory"
                >
                  Fechar
                </button>
              </div>
            </div>

            {replayEventos.length > 0 && (
              <input
                type="range"
                min={0}
                max={Math.max(0, replayEventos.length - 1)}
                value={Math.min(replayIndice, replayEventos.length - 1)}
                onChange={e => {
                  setReplayTocando(false);
                  setReplayIndice(Number.parseInt(e.target.value, 10));
                }}
                className="w-full accent-amber-400"
              />
            )}

            <div className="flex items-center justify-between gap-2 text-[11px]">
              {eventoReplayAtual ? (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-vitral uppercase px-1.5 py-0.5 rounded bg-v-elev border border-v-accent-dim/60 text-v-accent shrink-0">
                    {eventoReplayAtual.tipo}
                  </span>
                  <span className="font-mono-vitral text-v-dim shrink-0">
                    {eventoReplayAtual.criadoEm.slice(0, 16).replace('T', ' ')}
                  </span>
                  <span className="text-v-ivory truncate">{eventoReplayAtual.resumo}</span>
                </div>
              ) : (
                <span className="text-v-dim">Sem eventos históricos registrados neste projeto.</span>
              )}
            </div>
          </div>
        )}

        <div className="v-hud-island absolute bottom-3 left-3 z-20 inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-[11px]">
          <button
            type="button"
            title="Diminuir zoom (-)"
            onClick={() => ajustarZoomCentro(-0.12)}
            className="vitral-focus px-2 py-0.5 rounded-full hover:bg-v-card text-v-muted hover:text-v-ivory"
          >
            −
          </button>
          <button
            type="button"
            title="Enquadrar tudo (0)"
            onClick={enquadrarEspaco}
            className="vitral-focus font-mono-vitral px-2 py-0.5 rounded-full hover:bg-v-card text-v-accent"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            title="Aumentar zoom (+)"
            onClick={() => ajustarZoomCentro(0.12)}
            className="vitral-focus px-2 py-0.5 rounded-full hover:bg-v-card text-v-muted hover:text-v-ivory"
          >
            +
          </button>
          <span className="w-px h-3.5 bg-v-subtle mx-0.5" />
          <button
            type="button"
            onClick={() => focarPonto(hubPos.x, hubPos.y, 0.96)}
            className="vitral-focus px-2.5 py-0.5 rounded-full hover:bg-v-card text-v-muted hover:text-v-ivory"
          >
            Hub
          </button>
          <button
            type="button"
            onClick={() => setInspetorAberto(v => !v)}
            className={`vitral-focus px-2.5 py-0.5 rounded-full transition-colors ${
              inspetorAberto ? 'bg-v-elev text-v-accent font-medium' : 'text-v-muted hover:text-v-ivory hover:bg-v-card'
            }`}
          >
            Inspetor
          </button>
        </div>

        {podeSairParaTodos && zoom < limiarAvisoSaida && (
          <div className="v-hud-island v-fade-slide absolute bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-4 py-2 rounded-full space-y-1.5 min-w-[260px]">
            <div className="text-[11px] text-v-ivory text-center">
              Afaste mais para voltar a <span className="font-serif-vitral text-v-accent">Todos os Projetos</span>
            </div>
            <div className="h-1 w-full rounded-full bg-v-card overflow-hidden">
              <div
                className="h-full bg-v-accent transition-all duration-100"
                style={{
                  width: `${Math.max(
                    0,
                    Math.min(
                      100,
                      Math.round(((limiarAvisoSaida - zoom) / Math.max(0.05, limiarAvisoSaida - limiarSaida)) * 100),
                    ),
                  )}%`,
                }}
              />
            </div>
          </div>
        )}

        {customizacao.mostrarMinimapa && (viewW < mundoWReal * 0.94 || viewH < mundoHReal * 0.94) && (
          <div
            data-vitral-node="true"
            aria-label="Minimapa da Torre Espacial"
            style={{ width: `${miniW}px`, height: `${miniH}px` }}
            onPointerDown={e => {
              e.stopPropagation();
              navegarPeloMinimapa(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
            }}
            onPointerMove={e => {
              if (e.buttons !== 1) return;
              e.stopPropagation();
              navegarPeloMinimapa(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
            }}
            className="v-hud-island hidden sm:block absolute bottom-3 right-3 z-20 rounded-3xl overflow-hidden cursor-crosshair"
          >
            <svg width={miniW} height={miniH} viewBox={`0 0 ${mundoWReal} ${mundoHReal}`} className="block">
              <line x1={mundoWReal / 2} y1={0} x2={mundoWReal / 2} y2={mundoHReal} stroke="var(--v-gold)" strokeOpacity={0.14} strokeWidth={6} />
              <line x1={0} y1={mundoHReal / 2} x2={mundoWReal} y2={mundoHReal / 2} stroke="var(--v-gold)" strokeOpacity={0.14} strokeWidth={6} />
              <circle
                cx={mundoWReal / 2}
                cy={mundoHReal / 2}
                r={Math.min(mundoWReal, mundoHReal) * 0.34}
                fill="none"
                stroke="var(--v-gold)"
                strokeOpacity={0.14}
                strokeWidth={6}
                strokeDasharray="24 20"
              />
              <rect
                x={viewX}
                y={viewY}
                width={viewW}
                height={viewH}
                rx={28}
                fill="var(--v-gold)"
                fillOpacity={0.12}
                stroke="var(--v-gold)"
                strokeWidth={14}
              />
              {orq && posicoes.get(orq.id) && (
                <circle
                  cx={posicoes.get(orq.id)!.x}
                  cy={posicoes.get(orq.id)!.y}
                  r={46}
                  fill="var(--v-gold)"
                />
              )}
              {lateraisVisiveis.map(no => {
                const pos = posicoes.get(no.id);
                if (!pos) return null;
                const ehTemp = ehNoTemporario(no);
                const cor =
                  !ehTemp && (no.estado === 'BLOCKED' || no.syncRegras !== estado.registro.ultimaVersaoRegras)
                    ? 'var(--v-err)'
                    : no.estado === 'RUNNING'
                      ? ehTemp
                        ? 'var(--v-temp)'
                        : 'var(--v-ok)'
                      : ehTemp
                        ? 'var(--v-temp)'
                        : 'var(--v-muted)';
                if (ehTemp) {
                  return (
                    <circle
                      key={`mm-${no.id}`}
                      cx={pos.x}
                      cy={pos.y}
                      r={28}
                      fill="transparent"
                      stroke={cor}
                      strokeWidth={12}
                      strokeDasharray="16 10"
                    />
                  );
                }
                return <circle key={`mm-${no.id}`} cx={pos.x} cy={pos.y} r={30} fill={cor} />;
              })}
              {(customizacao.modoSwarmTorre === 'satelites' || customizacao.modoSwarmTorre === 'arvore') &&
                nosComSwarm.map(({ no, sw, workersPos }) =>
                  sw.workers
                    .filter(w => w.estado !== 'killed')
                    .map(w => {
                      const pw = workersPos.get(w.id);
                      if (!pw) return null;
                      return (
                        <circle
                          key={`mm-w-${no.id}-${w.id}`}
                          cx={pw.x}
                          cy={pw.y}
                          r={16}
                          fill={corEstadoWorkerVar(w.estado)}
                        />
                      );
                    }),
                )}
            </svg>
          </div>
        )}
      </div>

      {selected && inspetorAberto && (
        <aside className="v-drawer-in w-full sm:w-[390px] shrink-0 h-full overflow-y-auto vitral-scroll border-l border-v-accent-dim/70 bg-v-surface/98 p-4 space-y-4 z-30 absolute sm:static right-0 top-0 bottom-0">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-v-subtle">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-mono-vitral text-[11px] text-v-accent-dim uppercase">
                  {ehNoTemporario(selected) ? 'SESSÃO TEMPORÁRIA' : selected.tipo}
                </span>
                {ehNoTemporario(selected) && (
                  <span className="v-badge-temp font-mono-vitral text-[9px] uppercase px-1.5 py-0.5 rounded">
                    {selected.origemDescoberta === 'antigravity' ? 'Auto-descoberta' : 'Registro'}
                  </span>
                )}
              </div>
              <h3 className="font-serif-vitral text-lg text-v-accent truncate">{selected.nome}</h3>
              {selected.tituloConversa && selected.tituloConversa !== selected.nome && (
                <div className="text-xs text-v-dim truncate">{selected.tituloConversa}</div>
              )}
              {selected.conversationId && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(selected.conversationId).catch(() => {});
                    aoNotificar(`ID copiado: ${selected.conversationId}`);
                  }}
                  className="vitral-focus mt-1 font-mono-vitral text-[11px] text-v-dim hover:text-v-accent"
                >
                  ID: {selected.conversationId.slice(0, 13)}… (copiar)
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`font-mono-vitral text-xs px-2.5 py-1 rounded-full border ${
                  selected.estado === 'RUNNING'
                    ? 'text-v-ok border-v-ok/50 bg-v-ok/10'
                    : 'text-v-accent border-v-accent-dim bg-v-elev'
                }`}
              >
                {selected.estado}
              </span>
              <button
                type="button"
                onClick={() => setInspetorAberto(false)}
                className="vitral-focus px-2 py-1 rounded border border-v-border text-xs text-v-dim hover:text-v-ivory"
              >
                ×
              </button>
            </div>
          </div>

          {workerDestacado && (() => {
            const modeloAlvo = estado.preferencias?.esforcoWorkers?.[workerDestacado.id];
            const modeloRef = modeloAlvo || workerDestacado.modeloCurto || workerDestacado.modelo;
            const parsedW = parsearModeloEsforco(modeloRef);
            const slugSw = `gemini-4-${parsedW.familia.toLowerCase()}-${parsedW.esforco.toLowerCase()}`;
            return (
              <div className="p-3 rounded-md bg-v-elev border border-v-accent space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-vitral font-semibold text-v-accent">
                    Worker @{workerDestacado.id}
                  </span>
                  <span className="font-mono-vitral text-[11px] text-v-ok">{workerDestacado.estado}</span>
                </div>
                <div className="text-v-soft">{workerDestacado.papel}</div>
                <div className="text-v-ivory leading-snug">
                  {workerDestacado.foco || 'Sem foco específico registrado.'}
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono-vitral text-v-dim pt-1 border-t border-v-subtle">
                  <span>Atual: {workerDestacado.modeloCurto || workerDestacado.modelo}</span>
                  <span>workspace: {workerDestacado.workspace}</span>
                </div>
                <div className="pt-1.5 border-t border-v-subtle space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-v-dim">Ajustar esforço alvo</span>
                    <button
                      type="button"
                      onClick={() => {
                        const cmd = `swarm(action:"model", name:"${workerDestacado.id}", model:"${slugSw}")`;
                        navigator.clipboard?.writeText(cmd).catch(() => {});
                        aoNotificar(`Comando copiado: ${cmd}`);
                      }}
                      className="vitral-focus font-mono-vitral text-[10px] text-v-accent hover:underline"
                    >
                      Copiar swarm model
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="inline-flex rounded border border-v-border overflow-hidden">
                      {FAMILIAS_MODELO.map(f => (
                        <button
                          key={`w-fam-${f.id}`}
                          type="button"
                          onClick={() =>
                            trocarEsforcoWorker(workerDestacado.id, montarNomeModelo(f.id, parsedW.esforco))
                          }
                          className={`vitral-focus px-2 py-0.5 text-[10px] ${
                            parsedW.familia === f.id
                              ? 'bg-v-card text-v-accent font-medium'
                              : 'bg-v-surface text-v-muted'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <div className="inline-flex rounded border border-v-border overflow-hidden">
                      {NIVEIS_ESFORCO.map(lv => (
                        <button
                          key={`w-lv-${lv.id}`}
                          type="button"
                          onClick={() =>
                            trocarEsforcoWorker(workerDestacado.id, montarNomeModelo(parsedW.familia, lv.label))
                          }
                          className={`vitral-focus px-1.5 py-0.5 text-[10px] font-mono-vitral ${
                            parsedW.esforco === lv.label
                              ? 'bg-v-card text-v-accent font-medium'
                              : 'bg-v-surface text-v-muted'
                          }`}
                        >
                          {lv.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="p-3 rounded-md bg-v-card border border-v-accent-dim/50 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-v-accent uppercase tracking-wider">Atividade ao Vivo</span>
              <span className="font-mono-vitral text-v-ok">
                {rotuloFonte(selected.fonteEstadoVivo)} · {formatarHoraCurta(selected.ultimaAtividade)}
              </span>
            </div>
            <p className="text-xs text-v-ivory leading-relaxed">
              {selected.atividadeAtual || selected.resumo || 'Sem atividade recente registrada.'}
            </p>
          </div>

          {(() => {
            const { ativos: subSelAtivos, total: subSelTotal, lista: subsSel } = contarSubagentes(
              selected,
              filtroSubagentes,
              agoraSubMs,
            );
            if (subSelTotal === 0) return null;
            return (
              <div className="p-3 rounded-md bg-v-card border border-v-subtle space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-v-accent">Subagentes</span>
                  <span className="font-mono-vitral text-[11px] text-v-muted">
                    {subSelAtivos}/{subSelTotal}
                  </span>
                </div>
                <div className="space-y-2">
                  {subsSel.map(sub => {
                    const rodandoSub = sub.estado === 'RUNNING';
                    const selSub = selectedSubId === sub.conversationId;
                    return (
                      <div
                        key={`insp-sub-${sub.conversationId}`}
                        onClick={() => setSelectedSubId(sub.conversationId)}
                        className={`p-2 rounded border space-y-1 cursor-pointer transition-colors ${
                          selSub
                            ? 'border-v-accent bg-v-elev'
                            : rodandoSub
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

          {selected.ultimosPassos && selected.ultimosPassos.length > 0 && (
            <div className="p-3 rounded-md bg-v-card border border-v-subtle space-y-2">
              <div className="text-xs font-medium text-v-accent">Últimos Passos da Conversa</div>
              <ul className="space-y-2 border-l-2 border-v-border pl-3">
                {selected.ultimosPassos.map((passo, idx) => (
                  <li key={idx} className="space-y-0.5 text-xs">
                    <div className="flex items-center justify-between gap-2 font-mono-vitral text-[10px]">
                      <span
                        className={
                          passo.tipo === 'foco'
                            ? 'text-v-accent'
                            : passo.tipo === 'ferramenta'
                              ? 'text-v-info'
                              : 'text-v-ok'
                        }
                      >
                        {passo.tipo.toUpperCase()}
                      </span>
                      <span className="text-v-dim">
                        {formatarHoraCurta(passo.hora)}
                        {passo.tokens ? ` · ${formatarTokensCurtos(passo.tokens)} tk` : ''}
                      </span>
                    </div>
                    <p className="text-v-soft leading-snug">{passo.texto}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {selected.tokens && (
            <div className="p-3 rounded-md bg-v-card border border-v-subtle space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-v-accent font-medium">Tokens &amp; Esforço</span>
                <span className="font-mono-vitral text-v-ok">{selected.tokens.taxaCachePct}% cache</span>
              </div>
              <div className="h-1.5 rounded bg-v-bg overflow-hidden">
                <div className="h-full bg-v-ok" style={{ width: `${selected.tokens.taxaCachePct}%` }} />
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono-vitral text-[11px]">
                <div className="bg-v-surface rounded p-2">
                  <div className="text-v-dim">Hoje ({selected.tokens.turnosHoje} turnos)</div>
                  <div className="text-v-accent mt-0.5">
                    {formatarTokensCurtos(selected.tokens.entradaHoje)} in /{' '}
                    {formatarTokensCurtos(selected.tokens.saidaHoje)} out
                  </div>
                </div>
                <div className="bg-v-surface rounded p-2">
                  <div className="text-v-dim">Sessão ({selected.tokens.turnosTotal} turnos)</div>
                  <div className="text-v-ivory mt-0.5">
                    {formatarTokensCurtos(selected.tokens.entradaTotal)} in /{' '}
                    {formatarTokensCurtos(selected.tokens.saidaTotal)} out
                  </div>
                </div>
              </div>
            </div>
          )}

          <dl className="p-3 rounded-md bg-v-card border border-v-subtle space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-v-dim">Ordem Atual</dt>
              <dd className="font-mono-vitral text-v-ivory">{selected.ordemAtual ?? 'Ocioso'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-v-dim">Worktree</dt>
              <dd className="font-mono-vitral text-v-muted text-right truncate">{selected.worktree}</dd>
            </div>
            <div className="flex justify-between gap-2 items-center">
              <dt className="text-v-dim">{ehNoTemporario(selected) ? 'Ciclo de Vida' : 'Sync de Regras'}</dt>
              <dd className="flex items-center gap-2">
                {ehNoTemporario(selected) ? (
                  <span className="font-mono-vitral text-xs" style={{ color: 'var(--v-temp)' }}>
                    Efêmera (sem registro fixo)
                  </span>
                ) : (
                  <>
                    <span
                      className={`font-mono-vitral ${
                        selected.syncRegras === estado.registro.ultimaVersaoRegras ? 'text-v-ok' : 'text-v-err'
                      }`}
                    >
                      {selected.syncRegras} / {estado.registro.ultimaVersaoRegras}
                    </span>
                    {selected.syncRegras !== estado.registro.ultimaVersaoRegras && (
                      <button
                        type="button"
                        onClick={() => sincronizarNo(selected.id)}
                        className="vitral-focus px-2 py-0.5 rounded border border-v-accent-dim bg-v-elev text-xs text-v-accent"
                      >
                        Sync
                      </button>
                    )}
                  </>
                )}
              </dd>
            </div>
          </dl>

          {(selected.tipo === 'time' || nodeSwarm) && (
            <div className="p-3 rounded-md bg-v-card border border-v-subtle space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-v-accent">Swarm Vinculado</span>
                {nodeSwarm && (
                  <button
                    type="button"
                    onClick={() => aoNavegar('swarm', { swarmId: nodeSwarm.id })}
                    className="vitral-focus text-xs text-v-ok hover:underline font-mono-vitral"
                  >
                    Abrir Swarm →
                  </button>
                )}
              </div>
              {nodeSwarm ? (
                <div className="space-y-2">
                  <div className="space-y-1">
                    {nodeSwarm.workers.map(w => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setSelectedWorkerKey({ noId: selected.id, workerId: w.id })}
                        className={`vitral-focus w-full flex items-center justify-between text-xs px-2 py-1 rounded border ${
                          selectedWorkerKey?.workerId === w.id
                            ? 'border-v-accent bg-v-elev'
                            : 'border-transparent hover:bg-v-surface'
                        }`}
                      >
                        <span className="font-mono-vitral text-v-ivory">@{w.id}</span>
                        <span className="font-mono-vitral text-v-dim">{w.estado}</span>
                      </button>
                    ))}
                  </div>
                  {nodeSwarm.quadro.length > 0 && (
                    <div className="pt-1.5 border-t border-v-subtle space-y-1 text-[11px]">
                      <div className="text-v-dim uppercase tracking-wider text-[10px]">Mural do Swarm</div>
                      {nodeSwarm.quadro.slice(-3).map(m => (
                        <div key={`insp-msg-${m.id}`} className="text-v-muted leading-snug">
                          <span className="font-mono-vitral text-v-accent">{m.de}</span>{' '}
                          <span className="text-v-dim">→ {m.para}:</span> {m.texto}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-v-dim">Nenhum /swarm ativo vinculado a este time.</p>
              )}
            </div>
          )}

          {selected.origemDescoberta !== 'antigravity' && (() => {
            const parsedSel = parsearModeloEsforco(selected.modelo);
            return (
              <div className="p-3 rounded-md bg-v-card border border-v-subtle space-y-2.5">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="text-v-dim">Calibrar Modelo &amp; Esforço</span>
                  <button
                    type="button"
                    onClick={aoAbrirPerfisEsforco}
                    className="vitral-focus font-mono-vitral text-[11px] text-v-accent hover:underline"
                  >
                    Perfis em lote →
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-vitral bg-v-surface rounded px-2.5 py-1.5">
                  <span className="text-v-ivory">Configurado: {selected.modelo}</span>
                  {selected.modeloDetectado && (
                    <span className={selected.divergenciaModelo ? 'text-v-err' : 'text-v-ok'}>
                      Real (transcript): {selected.modeloDetectado}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-v-dim">Família</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {FAMILIAS_MODELO.map(f => (
                      <button
                        key={f.id}
                        type="button"
                        title={f.descricao}
                        onClick={() => trocarModelo(selected.id, montarNomeModelo(f.id, parsedSel.esforco))}
                        className={`vitral-focus px-2 py-1.5 rounded border text-left text-xs transition-colors ${
                          parsedSel.familia === f.id
                            ? 'border-v-accent bg-v-elev text-v-accent font-medium'
                            : 'border-v-border bg-v-surface text-v-muted hover:border-v-accent-dim'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span>{f.label}</span>
                          <span className="font-mono-vitral text-[10px] text-v-dim">{f.cost}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-v-dim">Nível de Esforço</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {NIVEIS_ESFORCO.map(lv => (
                      <button
                        key={lv.id}
                        type="button"
                        onClick={() => trocarModelo(selected.id, montarNomeModelo(parsedSel.familia, lv.label))}
                        className={`vitral-focus px-2 py-1.5 rounded border text-center text-xs font-mono-vitral transition-colors ${
                          parsedSel.esforco === lv.label
                            ? 'border-v-accent bg-v-elev text-v-accent font-medium'
                            : 'border-v-border bg-v-surface text-v-muted hover:border-v-accent-dim'
                        }`}
                      >
                        {lv.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}
        </aside>
      )}
    </section>
  );
}
