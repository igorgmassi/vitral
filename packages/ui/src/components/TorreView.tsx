import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { MODELOS_DISPONIVEIS, calibrarModeloNoApi, confirmarSyncApi } from '../api';
import type { ConfigCustomizacao } from '../customizacao';
import { formatarTokensCurtos } from '../notificacoes';
import type { EstadoProjetoCompleto, NoEquipe, SwarmEnxame, VisaoAtiva } from '../types';

interface Props {
  estado: EstadoProjetoCompleto;
  swarms: SwarmEnxame[];
  customizacao: ConfigCustomizacao;
  aoAbrirCustomizacao: () => void;
  aoNavegar: (visao: VisaoAtiva, extra?: { swarmId?: string }) => void;
  aoNotificar: (msg: string) => void;
  aoAtualizar: () => void;
}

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
  aoAbrirCustomizacao,
  aoNavegar,
  aoNotificar,
  aoAtualizar,
}: Props) {
  const nos = estado.registro.nos;
  const [selectedId, setSelectedId] = useState<string>(nos[0]?.id ?? 'orquestrador');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [inspetorAberto, setInspetorAberto] = useState<boolean>(customizacao.inspetorInicial);
  const [zoom, setZoom] = useState<number>(0.82);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 24, y: 24 });
  const [arrastando, setArrastando] = useState<boolean>(false);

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
    const ro = new ResizeObserver(() => {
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

  function focarPonto(xMundo: number, yMundo: number, novoZoom = 1.02) {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const z = Math.max(0.45, Math.min(2.0, novoZoom));
    setZoom(z);
    setPan({
      x: rect.width / 2 - xMundo * z,
      y: rect.height / 2 - yMundo * z,
    });
  }

  function ajustarZoomCentro(delta: number) {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const prox = Math.max(0.45, Math.min(2.0, zoom + delta));
    const fator = prox / zoom;
    setPan({
      x: cx - (cx - pan.x) * fator,
      y: cy - (cy - pan.y) * fator,
    });
    setZoom(prox);
  }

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
              className="vitral-focus px-3 py-1.5 rounded-full border border-[#8a642c]/60 bg-[#110d0e]/90 backdrop-blur text-xs flex items-center gap-2 hover:border-[#e2ba5d]"
            >
              <span className={`w-2 h-2 rounded-full ${runningCount > 0 ? 'bg-[#7be08a] v-pulse-dot' : 'bg-[#e2ba5d]'}`} />
              <span className="font-mono-vitral text-[#e2ba5d]">{runningCount}/{nos.length}</span>
              <span className="text-[#bfb3a4]">RUNNING</span>
            </button>

            <button
              type="button"
              onClick={() => aoNavegar('ordens')}
              className="vitral-focus px-3 py-1.5 rounded-full border border-white/[0.1] bg-[#110d0e]/90 backdrop-blur text-xs flex items-center gap-2 hover:border-[#8a642c]"
            >
              <span className="font-mono-vitral text-[#e2ba5d]">{activeOrders}</span>
              <span className="text-[#bfb3a4]">Ordens ativas</span>
            </button>

            <button
              type="button"
              onClick={() => aoNavegar('aprovacoes')}
              className={`vitral-focus px-3 py-1.5 rounded-full border backdrop-blur text-xs flex items-center gap-2 ${
                pendingApr > 0
                  ? 'border-[#961b26] bg-[#470b12]/90 text-[#f2e7ce]'
                  : 'border-white/[0.1] bg-[#110d0e]/90 text-[#bfb3a4] hover:border-[#8a642c]'
              }`}
            >
              <span className={`font-mono-vitral ${pendingApr > 0 ? 'text-[#f08a96]' : 'text-[#7be08a]'}`}>
                {pendingApr}
              </span>
              <span>APR</span>
            </button>

            <button
              type="button"
              onClick={() => aoNavegar('swarm')}
              className="vitral-focus px-3 py-1.5 rounded-full border border-white/[0.1] bg-[#110d0e]/90 backdrop-blur text-xs flex items-center gap-2 hover:border-[#8a642c]"
            >
              <span className="font-mono-vitral text-[#7be08a]">
                {swarmsParaKpi.length > 0 ? `${swarmWorking}/${swarmTotal}` : 'off'}
              </span>
              <span className="text-[#bfb3a4]">Swarm</span>
            </button>
          </div>

          {estado.alertas.length > 0 && (
            <div className="pointer-events-auto px-3 py-1.5 rounded-full border border-[#8a642c]/70 bg-[#1c1616]/90 backdrop-blur text-xs text-[#e2ba5d]">
              {estado.alertas.length} alerta(s) ativo(s)
            </div>
          )}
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
                <text x={220} y={42} textAnchor="middle" fill="#9e9183" fontSize="13" letterSpacing="2">
                  TIMES DE ENTREGA (WORKTREES)
                </text>
                <text x={HUB_X} y={42} textAnchor="middle" fill="#e2ba5d" fontSize="14" letterSpacing="3">
                  HUB CENTRAL
                </text>
                <text x={MUNDO_W - 220} y={42} textAnchor="middle" fill="#9e9183" fontSize="13" letterSpacing="2">
                  NÚCLEOS ESPECIALIZADOS
                </text>
              </>
            )}

            {customizacao.estiloConexao !== 'oculta' &&
              laterais.map(no => {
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
                  ? '#f08a96'
                  : isRun
                    ? '#7be08a'
                    : isSel || isHov
                      ? '#e2ba5d'
                      : '#6b5a4e';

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
                  isSel
                    ? 'bg-[#29211f] border-[#e2ba5d] shadow-[#e2ba5d]/15'
                    : isRun
                      ? 'bg-[#1c1616]/95 border-[#7be08a]'
                      : 'bg-[#1c1616]/95 border-[#8a642c]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-3 h-3 rounded-full shrink-0 ${isRun ? 'bg-[#7be08a] v-pulse-dot' : 'bg-[#e2ba5d]'}`} />
                    <span className="font-serif-vitral text-base text-[#e2ba5d] tracking-wider truncate">
                      {orq.nome}
                    </span>
                  </div>
                  <span className={`font-mono-vitral text-xs px-2 py-0.5 rounded-full border ${isRun ? 'text-[#7be08a] border-[#7be08a]/50 bg-[#7be08a]/10' : 'text-[#e2ba5d] border-[#8a642c] bg-[#110d0e]'}`}>
                    {orq.estado}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between font-mono-vitral text-xs text-[#bfb3a4]">
                  <span>{orq.modelo}</span>
                  <span>{orq.syncRegras} · {formatarHoraCurta(orq.ultimaAtividade)}</span>
                </div>

                <div className={`v-expand-grid ${expandido ? 'v-expand-grid-open' : ''}`}>
                  <div className="overflow-hidden">
                    <div className="mt-2.5 space-y-2 text-xs">
                      <p className="text-[#f2e7ce] line-clamp-2 leading-relaxed">
                        {orq.atividadeAtual || orq.resumo || 'Coordenação estratégica ativa'}
                      </p>
                      {orq.tokens && (
                        <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.06] font-mono-vitral text-[11px]">
                          <span className="text-[#e2ba5d]">
                            Hoje: {formatarTokensCurtos(orq.tokens.entradaHoje)} in / {formatarTokensCurtos(orq.tokens.saidaHoje)} out
                          </span>
                          <span className="text-[#7be08a]">{orq.tokens.taxaCachePct}% cache</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {laterais.map(no => {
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
                  isSel
                    ? 'bg-[#29211f] border-[#e2ba5d] shadow-[#e2ba5d]/15 z-10'
                    : hoveredId === no.id
                      ? 'bg-[#221b1b] border-[#8a642c] z-10'
                      : hasAlert
                        ? 'bg-[#1c1616]/95 border-[#961b26]'
                        : isRun
                          ? 'bg-[#1c1616]/95 border-[#7be08a]/80'
                          : 'bg-[#1c1616]/95 border-white/[0.12]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        isRun ? 'bg-[#7be08a] v-pulse-dot' : hasAlert ? 'bg-[#f08a96]' : 'bg-[#e2ba5d]'
                      }`}
                    />
                    <span className="font-semibold text-sm text-[#f2e7ce] truncate">{no.nome}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 font-mono-vitral text-[11px]">
                    <span className={isRun ? 'text-[#7be08a]' : hasAlert ? 'text-[#f08a96]' : 'text-[#9e9183]'}>
                      {no.estado}
                    </span>
                    <span className="text-[#7d7166]">· {formatarHoraCurta(no.ultimaAtividade)}</span>
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 font-mono-vitral text-[11px] text-[#bfb3a4]">
                  <span className="truncate">{no.modelo}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {no.ordemAtual && (
                      <span className="px-1.5 py-0.5 rounded bg-[#080607] border border-[#463a35] text-[#e2ba5d]">
                        {no.ordemAtual}
                      </span>
                    )}
                    <span className={desync ? 'text-[#f08a96]' : 'text-[#7be08a]'}>{no.syncRegras}</span>
                  </div>
                </div>

                <div className={`v-expand-grid ${expandido ? 'v-expand-grid-open' : ''}`}>
                  <div className="overflow-hidden">
                    <p className="mt-2 text-xs text-[#d6cab9] line-clamp-2 leading-relaxed">
                      {no.atividadeAtual || no.resumo || no.faseAtual || 'Ocioso'}
                    </p>

                    {(no.tokens || sw) && (
                      <div className="mt-2.5 pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 font-mono-vitral text-[11px]">
                        {no.tokens ? (
                          <span className="text-[#9e9183] truncate">
                            {formatarTokensCurtos(no.tokens.entradaHoje + no.tokens.saidaHoje)} hj · {no.tokens.taxaCachePct}% cache
                          </span>
                        ) : (
                          <span className="text-[#7d7166]">sem tokens</span>
                        )}
                        {sw && (
                          <span className="px-1.5 py-0.5 rounded bg-[#110d0e] border border-[#8a642c]/70 text-[#7be08a] shrink-0">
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

        <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-1.5 bg-[#110d0e]/92 backdrop-blur border border-[#8a642c]/60 rounded-lg p-1.5 shadow-2xl text-xs">
          <button
            type="button"
            title="Diminuir zoom"
            onClick={() => ajustarZoomCentro(-0.12)}
            className="vitral-focus px-2.5 py-1 rounded bg-[#1c1616] border border-[#463a35] hover:border-[#8a642c] text-[#f2e7ce]"
          >
            −
          </button>
          <span className="font-mono-vitral px-2 text-[#e2ba5d]">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            title="Aumentar zoom"
            onClick={() => ajustarZoomCentro(0.12)}
            className="vitral-focus px-2.5 py-1 rounded bg-[#1c1616] border border-[#463a35] hover:border-[#8a642c] text-[#f2e7ce]"
          >
            +
          </button>
          <button
            type="button"
            onClick={enquadrarEspaco}
            className="vitral-focus px-2.5 py-1 rounded bg-[#1c1616] border border-[#463a35] hover:border-[#8a642c] text-[#bfb3a4] hover:text-[#f2e7ce]"
          >
            Enquadrar
          </button>
          <button
            type="button"
            onClick={() => focarPonto(hubPos.x, hubPos.y, 0.96)}
            className="vitral-focus px-2.5 py-1 rounded bg-[#1c1616] border border-[#463a35] hover:border-[#8a642c] text-[#bfb3a4] hover:text-[#f2e7ce]"
          >
            Hub
          </button>
          <button
            type="button"
            onClick={aoAbrirCustomizacao}
            className="vitral-focus px-2.5 py-1 rounded bg-[#1c1616] border border-[#8a642c]/60 hover:border-[#e2ba5d] text-[#e2ba5d]"
          >
            Customizar
          </button>
          <button
            type="button"
            onClick={() => setInspetorAberto(v => !v)}
            className={`vitral-focus px-2.5 py-1 rounded border ${
              inspetorAberto ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]' : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4]'
            }`}
          >
            {inspetorAberto ? 'Ocultar Inspetor' : 'Abrir Inspetor'}
          </button>
        </div>
      </div>

      {selected && inspetorAberto && (
        <aside className="v-drawer-in w-full sm:w-[390px] shrink-0 h-full overflow-y-auto vitral-scroll border-l border-[#8a642c]/70 bg-[#110d0e]/98 p-4 space-y-4 z-30 absolute sm:static right-0 top-0 bottom-0">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/[0.08]">
            <div className="min-w-0">
              <span className="font-mono-vitral text-[11px] text-[#a4752c] uppercase">{selected.tipo}</span>
              <h3 className="font-serif-vitral text-lg text-[#e2ba5d] truncate">{selected.nome}</h3>
              {selected.tituloConversa && selected.tituloConversa !== selected.nome && (
                <div className="text-xs text-[#9e9183] truncate">{selected.tituloConversa}</div>
              )}
              {selected.conversationId && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(selected.conversationId).catch(() => {});
                    aoNotificar(`ID copiado: ${selected.conversationId}`);
                  }}
                  className="vitral-focus mt-1 font-mono-vitral text-[11px] text-[#9e9183] hover:text-[#e2ba5d]"
                >
                  ID: {selected.conversationId.slice(0, 13)}… (copiar)
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`font-mono-vitral text-xs px-2.5 py-1 rounded-full border ${
                  selected.estado === 'RUNNING'
                    ? 'text-[#7be08a] border-[#7be08a]/50 bg-[#7be08a]/10'
                    : 'text-[#e2ba5d] border-[#8a642c] bg-[#29211f]'
                }`}
              >
                {selected.estado}
              </span>
              <button
                type="button"
                onClick={() => setInspetorAberto(false)}
                className="vitral-focus px-2 py-1 rounded border border-[#463a35] text-xs text-[#9e9183] hover:text-[#f2e7ce]"
              >
                ×
              </button>
            </div>
          </div>

          <div className="p-3 rounded-md bg-[#1c1616] border border-[#8a642c]/50 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-[#e2ba5d] uppercase tracking-wider">Atividade ao Vivo</span>
              <span className="font-mono-vitral text-[#7be08a]">
                {rotuloFonte(selected.fonteEstadoVivo)} · {formatarHoraCurta(selected.ultimaAtividade)}
              </span>
            </div>
            <p className="text-xs text-[#f2e7ce] leading-relaxed">
              {selected.atividadeAtual || selected.resumo || 'Sem atividade recente registrada.'}
            </p>
          </div>

          {selected.ultimosPassos && selected.ultimosPassos.length > 0 && (
            <div className="p-3 rounded-md bg-[#1c1616] border border-white/[0.08] space-y-2">
              <div className="text-xs font-medium text-[#e2ba5d]">Últimos Passos da Conversa</div>
              <ul className="space-y-2 border-l-2 border-[#463a35] pl-3">
                {selected.ultimosPassos.map((passo, idx) => (
                  <li key={idx} className="space-y-0.5 text-xs">
                    <div className="flex items-center justify-between gap-2 font-mono-vitral text-[10px]">
                      <span
                        className={
                          passo.tipo === 'foco'
                            ? 'text-[#e2ba5d]'
                            : passo.tipo === 'ferramenta'
                              ? 'text-[#7d9cc8]'
                              : 'text-[#7be08a]'
                        }
                      >
                        {passo.tipo.toUpperCase()}
                      </span>
                      <span className="text-[#9e9183]">
                        {formatarHoraCurta(passo.hora)}
                        {passo.tokens ? ` · ${formatarTokensCurtos(passo.tokens)} tk` : ''}
                      </span>
                    </div>
                    <p className="text-[#d6cab9] leading-snug">{passo.texto}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {selected.tokens && (
            <div className="p-3 rounded-md bg-[#1c1616] border border-white/[0.08] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#e2ba5d] font-medium">Tokens &amp; Esforço</span>
                <span className="font-mono-vitral text-[#7be08a]">{selected.tokens.taxaCachePct}% cache</span>
              </div>
              <div className="h-1.5 rounded bg-[#080607] overflow-hidden">
                <div className="h-full bg-[#7be08a]" style={{ width: `${selected.tokens.taxaCachePct}%` }} />
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono-vitral text-[11px]">
                <div className="bg-[#110d0e] rounded p-2">
                  <div className="text-[#9e9183]">Hoje ({selected.tokens.turnosHoje} turnos)</div>
                  <div className="text-[#e2ba5d] mt-0.5">
                    {formatarTokensCurtos(selected.tokens.entradaHoje)} in /{' '}
                    {formatarTokensCurtos(selected.tokens.saidaHoje)} out
                  </div>
                </div>
                <div className="bg-[#110d0e] rounded p-2">
                  <div className="text-[#9e9183]">Sessão ({selected.tokens.turnosTotal} turnos)</div>
                  <div className="text-[#f2e7ce] mt-0.5">
                    {formatarTokensCurtos(selected.tokens.entradaTotal)} in /{' '}
                    {formatarTokensCurtos(selected.tokens.saidaTotal)} out
                  </div>
                </div>
              </div>
            </div>
          )}

          <dl className="p-3 rounded-md bg-[#1c1616] border border-white/[0.08] space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-[#9e9183]">Ordem Atual</dt>
              <dd className="font-mono-vitral text-[#f2e7ce]">{selected.ordemAtual ?? 'Ocioso'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#9e9183]">Worktree</dt>
              <dd className="font-mono-vitral text-[#bfb3a4] text-right truncate">{selected.worktree}</dd>
            </div>
            <div className="flex justify-between gap-2 items-center">
              <dt className="text-[#9e9183]">Sync de Regras</dt>
              <dd className="flex items-center gap-2">
                <span
                  className={`font-mono-vitral ${
                    selected.syncRegras === estado.registro.ultimaVersaoRegras ? 'text-[#7be08a]' : 'text-[#f08a96]'
                  }`}
                >
                  {selected.syncRegras} / {estado.registro.ultimaVersaoRegras}
                </span>
                {selected.syncRegras !== estado.registro.ultimaVersaoRegras && (
                  <button
                    type="button"
                    onClick={() => sincronizarNo(selected.id)}
                    className="vitral-focus px-2 py-0.5 rounded border border-[#8a642c] bg-[#29211f] text-xs text-[#e2ba5d]"
                  >
                    Sync
                  </button>
                )}
              </dd>
            </div>
          </dl>

          {selected.tipo === 'time' && (
            <div className="p-3 rounded-md bg-[#1c1616] border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#e2ba5d]">Swarm Vinculado</span>
                {nodeSwarm && (
                  <button
                    type="button"
                    onClick={() => aoNavegar('swarm', { swarmId: nodeSwarm.id })}
                    className="vitral-focus text-xs text-[#7be08a] hover:underline font-mono-vitral"
                  >
                    Abrir Swarm →
                  </button>
                )}
              </div>
              {nodeSwarm ? (
                <div className="space-y-1">
                  {nodeSwarm.workers.map(w => (
                    <div key={w.id} className="flex items-center justify-between text-xs">
                      <span className="font-mono-vitral text-[#f2e7ce]">@{w.id}</span>
                      <span className="font-mono-vitral text-[#9e9183]">{w.estado}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#9e9183]">Nenhum /swarm ativo vinculado a este time.</p>
              )}
            </div>
          )}

          <div className="p-3 rounded-md bg-[#1c1616] border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9e9183]">Calibrar Modelo</span>
              <span className="font-mono-vitral text-[#e2ba5d]">{selected.modelo}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {MODELOS_DISPONIVEIS.map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => trocarModelo(selected.id, m.id)}
                  className={`vitral-focus px-2 py-1.5 rounded border text-left text-xs transition-colors ${
                    selected.modelo === m.id
                      ? 'border-[#e2ba5d] bg-[#29211f] text-[#e2ba5d]'
                      : 'border-[#463a35] bg-[#110d0e] text-[#bfb3a4] hover:border-[#8a642c]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span>{m.label}</span>
                    <span className="font-mono-vitral text-[#9e9183]">{m.cost}</span>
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
