import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { MODELOS_DISPONIVEIS, calibrarModeloNoApi, confirmarSyncApi } from '../api';
import type { ConfigCustomizacao } from '../customizacao';
import { formatarTokensCurtos } from '../notificacoes';
import type { EstadoProjetoCompleto, NoEquipe, SwarmEnxame, VisaoAtiva } from '../types';

interface Props {
  estado: EstadoProjetoCompleto;
  swarms: SwarmEnxame[];
  customizacao: ConfigCustomizacao;
  focarNoId?: string | null;
  aoConsumirFocoNo?: () => void;
  aoNavegar: (visao: VisaoAtiva, extra?: { swarmId?: string }) => void;
  aoNotificar: (msg: string) => void;
  aoAtualizar: () => void;
}

type FiltroCanvas = 'todos' | 'running' | 'alertas' | 'sem-nucleos';

const MUNDO_W = 1520;
const MUNDO_H = 960;
const HUB_X = MUNDO_W / 2;
const CARD_W = 316;
const HUB_W = 356;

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

export function TorreView({
  estado,
  swarms,
  customizacao,
  focarNoId,
  aoConsumirFocoNo,
  aoNavegar,
  aoNotificar,
  aoAtualizar,
}: Props) {
  const nos = estado.registro.nos;
  const [selectedId, setSelectedId] = useState<string>(nos[0]?.id ?? 'orquestrador');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [filtroCanvas, setFiltroCanvas] = useState<FiltroCanvas>('todos');
  const [inspetorAberto, setInspetorAberto] = useState<boolean>(customizacao.inspetorInicial);
  const [zoom, setZoom] = useState<number>(0.82);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 24, y: 24 });
  const [arrastando, setArrastando] = useState<boolean>(false);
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

  const selected = nos.find(n => n.id === selectedId) ?? nos[0];
  const runningCount = nos.filter(n => n.estado === 'RUNNING').length;
  const activeOrders = estado.ordens.filter(o => o.status !== 'concluida' && o.status !== 'cancelada').length;
  const pendingApr = estado.aprovacoes.filter(a => a.status === 'pendente').length;

  const swarmsVinculados = swarms.filter(s =>
    nos.some(
      n =>
        (n.swarmId && s.id === n.swarmId) ||
        (n.conversationId && s.id === n.conversationId) ||
        s.timeIdVinculado === n.id,
    ),
  );
  const swarmsParaKpi = swarmsVinculados.length > 0 ? swarmsVinculados : swarms;

  let swarmWorking = 0;
  let swarmTotal = 0;
  for (const sw of swarmsParaKpi) {
    for (const w of sw.workers) {
      if (w.estado !== 'killed') swarmTotal += 1;
      if (w.estado === 'working') swarmWorking += 1;
    }
  }

  const orq = nos.find(n => n.tipo === 'orquestrador') ?? nos[0];
  const times = nos.filter(n => n.tipo === 'time');
  const nucleos = nos.filter(n => n.tipo === 'nucleo');
  const laterais = [...times, ...nucleos];

  const maxRows = Math.max(times.length, nucleos.length, 2);
  const mundoHReal =
    customizacao.layoutHub === 'grade'
      ? Math.max(MUNDO_H, maxRows * 168 + 310)
      : customizacao.layoutHub === 'orbital'
        ? 980
        : Math.max(MUNDO_H, maxRows * 176 + 140);

  const hubPos =
    customizacao.layoutHub === 'grade'
      ? { x: HUB_X, y: 155 }
      : { x: HUB_X, y: mundoHReal / 2 };

  const posicoes = new Map<string, { x: number; y: number }>();
  if (orq) posicoes.set(orq.id, hubPos);

  if (customizacao.layoutHub === 'orbital') {
    const totalOrb = laterais.length;
    laterais.forEach((no, idx) => {
      const ang = (idx / Math.max(1, totalOrb)) * Math.PI * 2 - Math.PI / 2;
      posicoes.set(no.id, {
        x: HUB_X + Math.cos(ang) * 525,
        y: hubPos.y + Math.sin(ang) * 345,
      });
    });
  } else if (customizacao.layoutHub === 'grade') {
    times.forEach((t, i) => {
      posicoes.set(t.id, { x: 290, y: 340 + i * 165 });
    });
    nucleos.forEach((n, i) => {
      const col = i % 2;
      const lin = Math.floor(i / 2);
      posicoes.set(n.id, { x: 860 + col * 365, y: 340 + lin * 165 });
    });
  } else {
    const posY = (idx: number, total: number, espaco: number) => {
      if (total <= 1) return hubPos.y;
      const alturaTotal = (total - 1) * espaco;
      return hubPos.y - alturaTotal / 2 + idx * espaco;
    };
    times.forEach((t, i) => posicoes.set(t.id, { x: 220, y: posY(i, times.length, 174) }));
    nucleos.forEach((n, i) => posicoes.set(n.id, { x: MUNDO_W - 220, y: posY(i, nucleos.length, 166) }));
  }

  const enquadrarEspaco = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const padX = 56;
    const padY = 84;
    const zx = (rect.width - padX) / MUNDO_W;
    const zy = (rect.height - padY) / mundoHReal;
    const z = Math.max(0.45, Math.min(1.15, Math.min(zx, zy)));
    setZoom(z);
    setPan({
      x: (rect.width - MUNDO_W * z) / 2,
      y: (rect.height - mundoHReal * z) / 2 + 12,
    });
  }, [mundoHReal]);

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
  }, [customizacao.layoutHub, enquadrarEspaco]);

  const focarPonto = useCallback((xMundo: number, yMundo: number, novoZoom = 1.02) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const z = Math.max(0.45, Math.min(2.0, novoZoom));
    setZoom(z);
    setPan({
      x: rect.width / 2 - xMundo * z,
      y: rect.height / 2 - yMundo * z,
    });
  }, []);

  const ajustarZoomCentro = useCallback((delta: number) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setZoom(currZoom => {
      const prox = Math.max(0.45, Math.min(2.0, currZoom + delta));
      const fator = prox / currZoom;
      setPan(currPan => ({
        x: cx - (cx - currPan.x) * fator,
        y: cy - (cy - currPan.y) * fator,
      }));
      return prox;
    });
  }, []);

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
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '0') {
        enquadrarEspaco();
      } else if (e.key === '+' || e.key === '=') {
        ajustarZoomCentro(0.12);
      } else if (e.key === '-') {
        ajustarZoomCentro(-0.12);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enquadrarEspaco, ajustarZoomCentro]);

  function aoRodaMouse(e: ReactWheelEvent<HTMLDivElement>) {
    e.preventDefault();
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    const prox = Math.max(0.45, Math.min(2.0, zoom + delta));
    const fator = prox / zoom;
    setPan({
      x: mouseX - (mouseX - pan.x) * fator,
      y: mouseY - (mouseY - pan.y) * fator,
    });
    setZoom(prox);
  }

  function iniciarArrasto(e: ReactPointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button, [data-vitral-node="true"]')) return;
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

  const swarmDoNo = (no: NoEquipe): SwarmEnxame | undefined =>
    swarms.find(
      s =>
        (no.swarmId && s.id === no.swarmId) ||
        (no.conversationId && s.id === no.conversationId) ||
        s.timeIdVinculado === no.id,
    );

  const nodeSwarm = selected ? swarmDoNo(selected) : undefined;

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

  async function sincronizarNo(noId: string) {
    try {
      const res = await confirmarSyncApi(estado.manifesto.projeto.slug, noId);
      aoNotificar(`Sync confirmado em ${res.versao}`);
      aoAtualizar();
    } catch (e) {
      aoNotificar(`Erro ao sincronizar: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const classeFundo =
    customizacao.fundoEspaco === 'liso'
      ? 'vitral-space-plain'
      : customizacao.fundoEspaco === 'grade'
        ? 'vitral-space-grid'
        : 'vitral-space-bg';

  const baseOpacity =
    customizacao.opacidadeConexao === 'sutil'
      ? 0.25
      : customizacao.opacidadeConexao === 'forte'
        ? 0.85
        : 0.52;

  const lateraisVisiveis = laterais.filter(no => {
    const desync = no.syncRegras !== estado.registro.ultimaVersaoRegras;
    const hasAlert = no.estado === 'BLOCKED' || desync;
    if (filtroCanvas === 'running') return no.estado === 'RUNNING';
    if (filtroCanvas === 'alertas') return hasAlert;
    if (filtroCanvas === 'sem-nucleos') return no.tipo !== 'nucleo';
    return true;
  });

  const miniW = 168;
  const miniH = Math.round((mundoHReal / MUNDO_W) * miniW);
  const viewX = Math.max(0, Math.min(MUNDO_W, -pan.x / zoom));
  const viewY = Math.max(0, Math.min(mundoHReal, -pan.y / zoom));
  const viewW = Math.min(MUNDO_W, canvasDim.width / zoom);
  const viewH = Math.min(mundoHReal, canvasDim.height / zoom);

  function navegarPeloMinimapa(clientX: number, clientY: number, rect: DOMRect) {
    const rx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    focarPonto(rx * MUNDO_W, ry * mundoHReal, zoom);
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
        }`}
      >
        <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={() => focarPonto(hubPos.x, hubPos.y, 0.95)}
              className="vitral-focus px-3 py-1.5 rounded-full border border-v-accent-dim/60 bg-v-surface/90 backdrop-blur text-xs flex items-center gap-2 hover:border-v-accent"
            >
              <span className={`w-2 h-2 rounded-full ${runningCount > 0 ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`} />
              <span className="font-mono-vitral text-v-accent">{runningCount}/{nos.length}</span>
              <span className="text-v-muted">RUNNING</span>
            </button>

            <button
              type="button"
              onClick={() => aoNavegar('ordens')}
              className="vitral-focus px-3 py-1.5 rounded-full border border-v-subtle bg-v-surface/90 backdrop-blur text-xs flex items-center gap-2 hover:border-v-accent-dim"
            >
              <span className="font-mono-vitral text-v-accent">{activeOrders}</span>
              <span className="text-v-muted">Ordens ativas</span>
            </button>

            {swarmsParaKpi.length > 0 && (
              <button
                type="button"
                onClick={() => aoNavegar('swarm')}
                className="vitral-focus px-3 py-1.5 rounded-full border border-v-subtle bg-v-surface/90 backdrop-blur text-xs flex items-center gap-2 hover:border-v-accent-dim"
              >
                <span className="font-mono-vitral text-v-ok">
                  {swarmWorking}/{swarmTotal}
                </span>
                <span className="text-v-muted">Swarm</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
            <div
              role="group"
              aria-label="Filtros rápidos da Torre"
              className="inline-flex items-center gap-1 p-1 rounded-full border border-v-subtle bg-v-surface/90 backdrop-blur text-[11px]"
            >
              {(
                [
                  ['todos', 'Todos'],
                  ['running', 'Só RUNNING'],
                  ['alertas', 'Alertas'],
                  ['sem-nucleos', 'Sem Núcleos'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFiltroCanvas(id)}
                  className={`vitral-focus px-2.5 py-0.5 rounded-full transition-colors ${
                    filtroCanvas === id
                      ? 'bg-v-elev text-v-accent font-medium border border-v-accent-dim/70'
                      : 'text-v-muted hover:text-v-ivory border border-transparent'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {estado.alertas.length > 0 && (
              <div className="px-3 py-1 rounded-full border border-v-accent-dim/70 bg-v-card/90 backdrop-blur text-xs text-v-accent">
                {estado.alertas.length} alerta(s)
              </div>
            )}
          </div>
        </div>

        <div
          style={{
            width: `${MUNDO_W}px`,
            height: `${mundoHReal}px`,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute top-0 left-0 will-change-transform"
        >
          <svg
            width={MUNDO_W}
            height={mundoHReal}
            viewBox={`0 0 ${MUNDO_W} ${mundoHReal}`}
            className="absolute inset-0 pointer-events-none"
          >
            {customizacao.layoutHub === 'hub-lateral' && (
              <>
                <text x={220} y={42} textAnchor="middle" fill="var(--v-dim)" fontSize="13" letterSpacing="2">
                  TIMES DE ENTREGA (WORKTREES)
                </text>
                <text x={HUB_X} y={42} textAnchor="middle" fill="var(--v-gold)" fontSize="14" letterSpacing="3">
                  HUB CENTRAL
                </text>
                <text x={MUNDO_W - 220} y={42} textAnchor="middle" fill="var(--v-dim)" fontSize="13" letterSpacing="2">
                  NÚCLEOS ESPECIALIZADOS
                </text>
              </>
            )}

            {customizacao.estiloConexao !== 'oculta' &&
              lateraisVisiveis.map(no => {
                const p = posicoes.get(no.id);
                if (!p) return null;
                const isRun = no.estado === 'RUNNING';
                const isSel = selected?.id === no.id;
                const isHov = hoveredId === no.id;
                const desync = no.syncRegras !== estado.registro.ultimaVersaoRegras;
                const alert = no.estado === 'BLOCKED' || desync;
                const emFoco = isHov || isSel || isRun || hoveredId === orq?.id;

                if (customizacao.estiloConexao === 'hover' && !isHov && !isSel && !isRun) {
                  return null;
                }

                const cor = alert
                  ? 'var(--v-err)'
                  : isRun
                    ? 'var(--v-ok)'
                    : isSel || isHov
                      ? 'var(--v-gold)'
                      : 'var(--v-border)';

                const op =
                  hoveredId && !emFoco
                    ? 0.12
                    : isSel || isHov || isRun
                      ? Math.min(1, baseOpacity + 0.35)
                      : baseOpacity;

                const largura = isSel || isHov ? 2.4 : isRun ? 2.2 : 1.4;
                const usarTracejado = customizacao.estiloConexao === 'tracejada' && isRun;

                return (
                  <path
                    key={`edge-${no.id}`}
                    d={montarCaminhoSvg(p.x, p.y, hubPos.x, hubPos.y, customizacao.formaConexao)}
                    fill="none"
                    stroke={cor}
                    strokeWidth={largura}
                    strokeOpacity={op}
                    className={usarTracejado ? 'v-edge-active' : ''}
                  />
                );
              })}
          </svg>

          {orq && (() => {
            const p = posicoes.get(orq.id) ?? hubPos;
            const isSel = selected?.id === orq.id;
            const isRun = orq.estado === 'RUNNING';
            const expandido =
              customizacao.modoCardHub === 'detalhado' ||
              (customizacao.modoCardHub === 'hover-expand' && (hoveredId === orq.id || isSel));

            return (
              <div
                key={orq.id}
                data-vitral-node="true"
                role="button"
                tabIndex={0}
                onClick={() => {
                  setSelectedId(orq.id);
                  setInspetorAberto(true);
                }}
                onDoubleClick={() => focarPonto(p.x, p.y, 1.05)}
                onMouseEnter={() => setHoveredId(orq.id)}
                onMouseLeave={() => setHoveredId(null)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setSelectedId(orq.id);
                    setInspetorAberto(true);
                  }
                }}
                style={{
                  width: `${HUB_W}px`,
                  left: `${p.x}px`,
                  top: `${p.y}px`,
                  transform: 'translate(-50%, -50%)',
                }}
                className={`vitral-focus absolute rounded-xl border-2 p-4 cursor-pointer transition-all shadow-2xl ${
                  hoveredId === orq.id
                    ? 'bg-v-elev border-v-accent shadow-v-accent/20 z-30'
                    : isSel
                      ? 'bg-v-elev border-v-accent shadow-v-accent/15 z-20'
                      : isRun
                        ? 'bg-v-card/95 border-v-ok z-10'
                        : 'bg-v-card/95 border-v-accent-dim z-10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-v-subtle">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-3 h-3 rounded-full shrink-0 ${isRun ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`} />
                    <span className="font-serif-vitral text-base text-v-accent tracking-wider truncate">
                      {orq.nome}
                    </span>
                  </div>
                  <span className={`font-mono-vitral text-xs px-2 py-0.5 rounded-full border ${isRun ? 'text-v-ok border-v-ok/50 bg-v-ok/10' : 'text-v-accent border-v-accent-dim bg-v-surface'}`}>
                    {orq.estado}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between font-mono-vitral text-xs text-v-muted">
                  <span>{orq.modelo}</span>
                  <span>{orq.syncRegras} · {formatarHoraCurta(orq.ultimaAtividade)}</span>
                </div>

                <div className={`v-expand-grid ${expandido ? 'v-expand-grid-open' : ''}`}>
                  <div className="overflow-hidden">
                    <div className="mt-2.5 space-y-2 text-xs">
                      <p className="text-v-ivory line-clamp-2 leading-relaxed">
                        {orq.atividadeAtual || orq.resumo || 'Coordenação estratégica ativa'}
                      </p>
                      {orq.tokens && (
                        <div className="flex items-center justify-between pt-1.5 border-t border-v-subtle font-mono-vitral text-[11px]">
                          <span className="text-v-accent">
                            Hoje: {formatarTokensCurtos(orq.tokens.entradaHoje)} in / {formatarTokensCurtos(orq.tokens.saidaHoje)} out
                          </span>
                          <span className="text-v-ok">{orq.tokens.taxaCachePct}% cache</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {lateraisVisiveis.map(no => {
            const p = posicoes.get(no.id);
            if (!p) return null;
            const isSel = selected?.id === no.id;
            const isRun = no.estado === 'RUNNING';
            const desync = no.syncRegras !== estado.registro.ultimaVersaoRegras;
            const hasAlert = no.estado === 'BLOCKED' || desync;
            const sw = swarmDoNo(no);
            const swW = sw ? sw.workers.filter(w => w.estado === 'working').length : 0;
            const swT = sw ? sw.workers.filter(w => w.estado !== 'killed').length : 0;
            const dimmed = hoveredId && hoveredId !== no.id && hoveredId !== orq?.id;
            const expandido =
              customizacao.modoCardHub === 'detalhado' ||
              (customizacao.modoCardHub === 'hover-expand' && (hoveredId === no.id || isSel));

            return (
              <div
                key={no.id}
                data-vitral-node="true"
                role="button"
                tabIndex={0}
                onClick={() => {
                  setSelectedId(no.id);
                  setInspetorAberto(true);
                }}
                onDoubleClick={() => focarPonto(p.x, p.y, 1.08)}
                onMouseEnter={() => setHoveredId(no.id)}
                onMouseLeave={() => setHoveredId(null)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setSelectedId(no.id);
                    setInspetorAberto(true);
                  }
                }}
                style={{
                  width: `${CARD_W}px`,
                  left: `${p.x}px`,
                  top: `${p.y}px`,
                  transform: 'translate(-50%, -50%)',
                  opacity: dimmed ? 0.52 : 1,
                }}
                className={`vitral-focus absolute rounded-lg border p-3.5 cursor-pointer transition-all shadow-xl ${
                  hoveredId === no.id
                    ? 'bg-v-card border-v-accent-dim z-30'
                    : isSel
                      ? 'bg-v-elev border-v-accent shadow-v-accent/15 z-20'
                      : hasAlert
                        ? 'bg-v-card/95 border-v-crimson'
                        : isRun
                          ? 'bg-v-card/95 border-v-ok/80'
                          : 'bg-v-card/95 border-v-subtle'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        isRun ? 'bg-v-ok v-pulse-dot' : hasAlert ? 'bg-v-err' : 'bg-v-accent'
                      }`}
                    />
                    <span className="font-semibold text-sm text-v-ivory truncate">{no.nome}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 font-mono-vitral text-[11px]">
                    <span className={isRun ? 'text-v-ok' : hasAlert ? 'text-v-err' : 'text-v-dim'}>
                      {no.estado}
                    </span>
                    <span className="text-v-dim">· {formatarHoraCurta(no.ultimaAtividade)}</span>
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 font-mono-vitral text-[11px] text-v-muted">
                  <span className="truncate">{no.modelo}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {no.ordemAtual && (
                      <span className="px-1.5 py-0.5 rounded bg-v-bg border border-v-border text-v-accent">
                        {no.ordemAtual}
                      </span>
                    )}
                    <span className={desync ? 'text-v-err' : 'text-v-ok'}>{no.syncRegras}</span>
                  </div>
                </div>

                <div className={`v-expand-grid ${expandido ? 'v-expand-grid-open' : ''}`}>
                  <div className="overflow-hidden">
                    <p className="mt-2 text-xs text-v-soft line-clamp-2 leading-relaxed">
                      {no.atividadeAtual || no.resumo || no.faseAtual || 'Ocioso'}
                    </p>

                    {(no.tokens || sw) && (
                      <div className="mt-2.5 pt-2 border-t border-v-subtle flex items-center justify-between gap-2 font-mono-vitral text-[11px]">
                        {no.tokens ? (
                          <span className="text-v-dim truncate">
                            {formatarTokensCurtos(no.tokens.entradaHoje + no.tokens.saidaHoje)} hj · {no.tokens.taxaCachePct}% cache
                          </span>
                        ) : (
                          <span className="text-v-dim">sem tokens</span>
                        )}
                        {sw && (
                          <span className="px-1.5 py-0.5 rounded bg-v-surface border border-v-accent-dim/70 text-v-ok shrink-0">
                            SW {swW}/{swT}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-1.5 bg-v-surface/92 backdrop-blur border border-v-accent-dim/60 rounded-lg p-1.5 shadow-2xl text-xs">
          <button
            type="button"
            title="Diminuir zoom"
            onClick={() => ajustarZoomCentro(-0.12)}
            className="vitral-focus px-2.5 py-1 rounded bg-v-card border border-v-border hover:border-v-accent-dim text-v-ivory"
          >
            −
          </button>
          <span className="font-mono-vitral px-2 text-v-accent">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            title="Aumentar zoom"
            onClick={() => ajustarZoomCentro(0.12)}
            className="vitral-focus px-2.5 py-1 rounded bg-v-card border border-v-border hover:border-v-accent-dim text-v-ivory"
          >
            +
          </button>
          <button
            type="button"
            onClick={enquadrarEspaco}
            className="vitral-focus px-2.5 py-1 rounded bg-v-card border border-v-border hover:border-v-accent-dim text-v-muted hover:text-v-ivory"
          >
            Enquadrar
          </button>
          <button
            type="button"
            onClick={() => focarPonto(hubPos.x, hubPos.y, 0.96)}
            className="vitral-focus px-2.5 py-1 rounded bg-v-card border border-v-border hover:border-v-accent-dim text-v-muted hover:text-v-ivory"
          >
            Hub
          </button>
          <button
            type="button"
            onClick={() => setInspetorAberto(v => !v)}
            className={`vitral-focus px-2.5 py-1 rounded border ${
              inspetorAberto ? 'border-v-accent-dim bg-v-elev text-v-accent' : 'border-v-border bg-v-card text-v-muted'
            }`}
          >
            {inspetorAberto ? 'Ocultar Inspetor' : 'Abrir Inspetor'}
          </button>
        </div>

        {customizacao.mostrarMinimapa && (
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
            className="hidden sm:block absolute bottom-3 right-3 z-20 rounded-lg border border-v-accent-dim/60 bg-v-surface/90 backdrop-blur shadow-2xl overflow-hidden cursor-crosshair"
          >
            <svg width={miniW} height={miniH} viewBox={`0 0 ${MUNDO_W} ${mundoHReal}`} className="block">
              <rect
                x={viewX}
                y={viewY}
                width={viewW}
                height={viewH}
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
                const cor =
                  no.estado === 'BLOCKED' || no.syncRegras !== estado.registro.ultimaVersaoRegras
                    ? 'var(--v-err)'
                    : no.estado === 'RUNNING'
                      ? 'var(--v-ok)'
                      : 'var(--v-muted)';
                return <circle key={`mm-${no.id}`} cx={pos.x} cy={pos.y} r={30} fill={cor} />;
              })}
            </svg>
          </div>
        )}
      </div>

      {selected && inspetorAberto && (
        <aside className="v-drawer-in w-full sm:w-[390px] shrink-0 h-full overflow-y-auto vitral-scroll border-l border-v-accent-dim/70 bg-v-surface/98 p-4 space-y-4 z-30 absolute sm:static right-0 top-0 bottom-0">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-v-subtle">
            <div className="min-w-0">
              <span className="font-mono-vitral text-[11px] text-v-accent-dim uppercase">{selected.tipo}</span>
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
              <dt className="text-v-dim">Sync de Regras</dt>
              <dd className="flex items-center gap-2">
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
              </dd>
            </div>
          </dl>

          {selected.tipo === 'time' && (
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
                <div className="space-y-1">
                  {nodeSwarm.workers.map(w => (
                    <div key={w.id} className="flex items-center justify-between text-xs">
                      <span className="font-mono-vitral text-v-ivory">@{w.id}</span>
                      <span className="font-mono-vitral text-v-dim">{w.estado}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-v-dim">Nenhum /swarm ativo vinculado a este time.</p>
              )}
            </div>
          )}

          <div className="p-3 rounded-md bg-v-card border border-v-subtle space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-v-dim">Calibrar Modelo</span>
              <span className="font-mono-vitral text-v-accent">{selected.modelo}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {MODELOS_DISPONIVEIS.map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => trocarModelo(selected.id, m.id)}
                  className={`vitral-focus px-2 py-1.5 rounded border text-left text-xs transition-colors ${
                    selected.modelo === m.id
                      ? 'border-v-accent bg-v-elev text-v-accent'
                      : 'border-v-border bg-v-surface text-v-muted hover:border-v-accent-dim'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span>{m.label}</span>
                    <span className="font-mono-vitral text-v-dim">{m.cost}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </aside>
      )}
    </section>
  );
}
