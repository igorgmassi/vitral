import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { alternarFavoritoApi, buscarEstado, resolverCaminhoApi, selecionarProjetoApi } from './api';
import { AcessoRemotoModal } from './components/AcessoRemotoModal';
import { AprovacoesView } from './components/AprovacoesView';
import { AttachModal } from './components/AttachModal';
import { BibliotecaView } from './components/BibliotecaView';
import { CatedralCosmicaView } from './components/CatedralCosmicaView';
import { ComandoMobileDrawer } from './components/ComandoMobileDrawer';
import { CommandPalette } from './components/CommandPalette';
import { CustomizacaoDrawer } from './components/CustomizacaoDrawer';
import { DockOperacao } from './components/DockOperacao';
import { DocumentoPopupModal } from './components/DocumentoPopupModal';
import { EvidenciasView } from './components/EvidenciasView';
import { FinOpsView } from './components/FinOpsView';
import { FontesModal } from './components/FontesModal';
import { GitRadarView } from './components/GitRadarView';
import { MuralView } from './components/MuralView';
import { OrdensView } from './components/OrdensView';
import { PerfisEsforcoModal } from './components/PerfisEsforcoModal';
import { RevisaoView } from './components/RevisaoView';
import { SwarmView } from './components/SwarmView';
import { TerminalTmuxModal } from './components/TerminalTmuxModal';
import { TorreTodosView } from './components/TorreTodosView';
import { TorreView } from './components/TorreView';
import {
  CUSTOMIZACAO_PADRAO,
  aplicarCustomizacaoNoDocumento,
  carregarCustomizacao,
  salvarCustomizacao,
  type ConfigCustomizacao,
} from './customizacao';
import { formatarTokensCurtos, notificarNavegador, tocarSinoDiscreto } from './notificacoes';
import type { FavoritoProjeto, NoGrafoConhecimento, SnapshotSidecar, VisaoAtiva } from './types';

interface AlertaSessao {
  id: string;
  hora: string;
  titulo: string;
  detalhe: string;
  visao: VisaoAtiva;
  lido: boolean;
}

const VISOES: Array<{ id: VisaoAtiva; label: string; shortcut: string; icon: ReactElement }> = [
  {
    id: 'torre',
    label: 'Torre Espacial',
    shortcut: '1',
    icon: <path d="M3 10L10 3L17 10V17H12.5V12H7.5V17H3V10Z" />,
  },
  {
    id: 'ordens',
    label: 'Esteira ORD',
    shortcut: '2',
    icon: (
      <>
        <rect x="3" y="4" width="5" height="12" rx="1" />
        <rect x="12" y="4" width="5" height="8" rx="1" />
      </>
    ),
  },
  {
    id: 'revisao',
    label: 'Pronto p/ Revisão',
    shortcut: '9',
    icon: (
      <>
        <path d="M4 10.5L8 14.5L16 6" />
        <path d="M4 5H11" />
      </>
    ),
  },
  {
    id: 'aprovacoes',
    label: 'Central APR',
    shortcut: '3',
    icon: (
      <>
        <path d="M5 10.5L8.5 14L15 6.5" />
        <rect x="2.5" y="2.5" width="15" height="15" rx="2" />
      </>
    ),
  },
  {
    id: 'evidencias',
    label: 'Evidências',
    shortcut: '4',
    icon: (
      <>
        <rect x="2.5" y="4" width="15" height="12" rx="1.5" />
        <path d="M5.5 13L8.5 10L11 12.5L13.5 9.5L15.5 13" />
      </>
    ),
  },
  {
    id: 'mural',
    label: 'Mural & Regras',
    shortcut: '5',
    icon: <path d="M4 5.5H16M4 10H16M4 14.5H11" />,
  },
  {
    id: 'swarm',
    label: 'Swarm',
    shortcut: '6',
    icon: (
      <>
        <circle cx="10" cy="10" r="2.2" />
        <circle cx="4.5" cy="5.5" r="1.7" />
        <circle cx="15.5" cy="5.5" r="1.7" />
        <circle cx="4.5" cy="14.5" r="1.7" />
        <circle cx="15.5" cy="14.5" r="1.7" />
        <path d="M6 6.8L8.4 8.7M14 6.8L11.6 8.7M6 13.2L8.4 11.3M14 13.2L11.6 11.3" />
      </>
    ),
  },
  {
    id: 'git',
    label: 'Repositórios & Git',
    shortcut: '7',
    icon: (
      <>
        <circle cx="6" cy="5" r="1.8" />
        <circle cx="6" cy="15" r="1.8" />
        <circle cx="14" cy="9" r="1.8" />
        <path d="M6 6.8V13.2M7.6 14L12.5 10.2" />
      </>
    ),
  },
  {
    id: 'biblioteca',
    label: 'Biblioteca',
    shortcut: '8',
    icon: (
      <>
        <path d="M4.5 3.5H13.5L16 6V16.5H4.5V3.5Z" />
        <path d="M7.5 9H13M7.5 12H13" />
      </>
    ),
  },
  {
    id: 'finops',
    label: 'FinOps & OTel',
    shortcut: 'F',
    icon: (
      <>
        <path d="M4 15.5V10.5M8.5 15.5V7M13 15.5V4.5M16.5 15.5V8.5" />
      </>
    ),
  },
];

export function App() {
  const [snapshot, setSnapshot] = useState<SnapshotSidecar | null>(null);
  const [customizacao, setCustomizacao] = useState<ConfigCustomizacao>(() => carregarCustomizacao());
  const [visao, setVisao] = useState<VisaoAtiva>(() => carregarCustomizacao().abaInicial);
  const [verTodosProjetos, setVerTodosProjetos] = useState(false);
  const [popoverAberto, setPopoverAberto] = useState(false);
  const [favHoverAberto, setFavHoverAberto] = useState(false);
  const [buscaProjeto, setBuscaProjeto] = useState('');
  const [attachAberto, setAttachAberto] = useState(false);
  const [fontesAberto, setFontesAberto] = useState(false);
  const [perfisEsforcoAberto, setPerfisEsforcoAberto] = useState(false);
  const [remotoAberto, setRemotoAberto] = useState(false);
  const [terminalAberto, setTerminalAberto] = useState(false);
  const [comandoMobileAberto, setComandoMobileAberto] = useState(false);
  const [customizacaoAberta, setCustomizacaoAberta] = useState(false);
  const [modoCatedral, setModoCatedral] = useState(false);
  const [docPopupAlvo, setDocPopupAlvo] = useState<{ slugProjeto: string; favorito: FavoritoProjeto } | null>(null);
  const [sinoAberto, setSinoAberto] = useState(false);
  const [docInicialId, setDocInicialId] = useState<string | null>(null);
  const [ordemInicialId, setOrdemInicialId] = useState<string | null>(null);
  const [repoInicialNome, setRepoInicialNome] = useState<string | null>(null);
  const [focarNoId, setFocarNoId] = useState<string | null>(null);
  const [notifNavAtiva, setNotifNavAtiva] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vitral.notif.nav') === 'true';
    } catch {
      return false;
    }
  });
  const [somAtivo, setSomAtivo] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vitral.notif.som') !== 'false';
    } catch {
      return true;
    }
  });
  const [alertasSessao, setAlertasSessao] = useState<AlertaSessao[]>([]);
  const refAnterior = useRef<{
    projeto: string | null;
    nos: Map<string, string>;
    ordens: Map<string, string>;
    aprs: Set<string>;
  } | null>(null);
  const inicializouVisaoTodosRef = useRef(false);
  const [cmdkAberto, setCmdkAberto] = useState(false);
  const [swarmId, setSwarmId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [sseAtivo, setSseAtivo] = useState(false);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [horaAtual, setHoraAtual] = useState(() =>
    new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setHoraAtual(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const notificar = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(prev => (prev === msg ? null : prev)), 3500);
  }, []);

  const carregar = useCallback(async (slug?: string | null) => {
    try {
      const data = await buscarEstado(slug);
      setSnapshot(data);
      setErroCarga(null);
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    carregar();
    const es = new EventSource(resolverCaminhoApi('eventos'));
    es.onopen = () => setSseAtivo(true);
    es.onerror = () => setSseAtivo(false);
    es.onmessage = ev => {
      try {
        const data = JSON.parse(ev.data) as SnapshotSidecar;
        setSnapshot(data);
        setErroCarga(null);
      } catch {
      }
    };
    return () => es.close();
  }, [carregar]);

  const estado = snapshot?.estado ?? null;
  const projetos = snapshot?.projetos ?? [];
  const projetosVivos = snapshot?.projetosVivos ?? [];
  const vivoPorSlug = new Map(projetosVivos.map(pv => [pv.slug, pv]));
  const existeProjetoCore = projetosVivos.some(pv => pv.ehCore) || projetos.some(p => p.ehCore);
  const swarms = snapshot?.swarms ?? [];

  useEffect(() => {
    if (inicializouVisaoTodosRef.current || !snapshot) return;
    inicializouVisaoTodosRef.current = true;
    const vivos = snapshot.projetosVivos ?? [];
    if (vivos.length > 1 && vivos.some(p => p.ehCore) && visao === 'torre') {
      setVerTodosProjetos(true);
    }
  }, [snapshot, visao]);

  async function trocarProjeto(slug: string, opts?: { focarNo?: string }) {
    setPopoverAberto(false);
    setVerTodosProjetos(false);
    try {
      await selecionarProjetoApi(slug);
      await carregar(slug);
      if (opts?.focarNo) {
        setVisao('torre');
        setFocarNoId(opts.focarNo);
      }
      notificar(`Projeto alternado para ${slug}`);
    } catch (e) {
      notificar(`Erro ao trocar projeto: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkAberto(v => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setCustomizacaoAberta(v => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (modoCatedral) {
          setModoCatedral(false);
          return;
        }
        setCmdkAberto(false);
        setPopoverAberto(false);
        setFavHoverAberto(false);
        setAttachAberto(false);
        setFontesAberto(false);
        setPerfisEsforcoAberto(false);
        setRemotoAberto(false);
        setTerminalAberto(false);
        setComandoMobileAberto(false);
        setSinoAberto(false);
        setCustomizacaoAberta(false);
        setDocPopupAlvo(null);
        return;
      }
      const alvo = e.target as HTMLElement | null;
      const tag = alvo?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || alvo?.isContentEditable) return;
      const modalAberto =
        cmdkAberto ||
        attachAberto ||
        fontesAberto ||
        perfisEsforcoAberto ||
        remotoAberto ||
        terminalAberto ||
        comandoMobileAberto ||
        customizacaoAberta ||
        Boolean(docPopupAlvo);
      if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey && !e.altKey && !modalAberto) {
        e.preventDefault();
        setModoCatedral(v => !v);
        return;
      }
      if (modoCatedral) return;
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '0' && projetos.length > 1) {
          e.preventDefault();
          if (visao !== 'torre') {
            setVisao('torre');
            setVerTodosProjetos(true);
          } else {
            setVerTodosProjetos(v => !v);
          }
          return;
        }
        if (/^[1-9]$/.test(e.key)) {
          const alvo = projetos[Number(e.key) - 1];
          if (alvo) {
            e.preventDefault();
            trocarProjeto(alvo.slug);
          }
        }
        return;
      }
      if (e.key === ',' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setCustomizacaoAberta(v => !v);
        return;
      }
      if (e.key.toLowerCase() === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setCustomizacao(curr => {
          const prox = { ...curr, modoZen: !curr.modoZen };
          salvarCustomizacao(prox);
          return prox;
        });
        return;
      }
      const achada = VISOES.find(
        v => v.shortcut.toLowerCase() === e.key.toLowerCase() && !customizacao.abasOcultas.includes(v.id),
      );
      if (achada) {
        setVisao(achada.id);
      }
    };
    const onPointerDownDoc = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest('[data-projeto-popover="true"]')) {
        setPopoverAberto(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDownDoc);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDownDoc);
    };
  }, [
    attachAberto,
    cmdkAberto,
    customizacao.abasOcultas,
    customizacaoAberta,
    docPopupAlvo,
    fontesAberto,
    modoCatedral,
    perfisEsforcoAberto,
    projetos,
    remotoAberto,
    terminalAberto,
    comandoMobileAberto,
    visao,
  ]);
  const favoritos = estado?.preferencias?.favoritos ?? [];
  const favoritosIds = new Set(favoritos.map(f => f.id));
  const ordensRevisadas = estado?.preferencias?.ordensRevisadas ?? {};
  const pendentesRevisao = estado
    ? estado.ordens.filter(o => (o.status === 'em_revisao' || o.status === 'concluida') && !ordensRevisadas[o.id]).length
    : 0;
  const pendentesApr = estado ? estado.aprovacoes.filter(a => a.status === 'pendente').length : 0;
  const ordensAtivas = estado
    ? estado.ordens.filter(o => o.status !== 'concluida' && o.status !== 'cancelada').length
    : 0;
  const naoLidas = alertasSessao.filter(a => !a.lido).length;

  useEffect(() => {
    if (!estado) return;
    const slug = estado.manifesto.projeto.slug;
    const nosMap = new Map<string, string>();
    for (const n of estado.registro.nos) nosMap.set(n.id, n.estado);
    const ordensMap = new Map<string, string>();
    for (const o of estado.ordens) ordensMap.set(o.id, o.status);
    const aprsSet = new Set<string>();
    for (const a of estado.aprovacoes) if (a.status === 'pendente') aprsSet.add(a.id);

    const prev = refAnterior.current;
    if (!prev || prev.projeto !== slug) {
      refAnterior.current = { projeto: slug, nos: nosMap, ordens: ordensMap, aprs: aprsSet };
      return;
    }

    const novos: AlertaSessao[] = [];
    const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    for (const n of estado.registro.nos) {
      if (prev.nos.get(n.id) === 'RUNNING' && n.estado === 'IDLE') {
        novos.push({
          id: `no-${n.id}-${Date.now()}`,
          hora,
          titulo: `${n.nome} concluiu execução`,
          detalhe: n.atividadeAtual || n.resumo || 'Voltou para IDLE',
          visao: 'torre',
          lido: false,
        });
      }
    }

    for (const a of estado.aprovacoes) {
      if (a.status === 'pendente' && !prev.aprs.has(a.id)) {
        novos.push({
          id: `apr-${a.id}-${Date.now()}`,
          hora,
          titulo: `Nova aprovação: ${a.id}`,
          detalhe: a.titulo,
          visao: 'aprovacoes',
          lido: false,
        });
      }
    }

    for (const o of estado.ordens) {
      const ant = prev.ordens.get(o.id);
      if (
        ant &&
        ant !== o.status &&
        (o.status === 'em_revisao' || o.status === 'concluida' || o.status === 'bloqueada')
      ) {
        novos.push({
          id: `ord-${o.id}-${Date.now()}`,
          hora,
          titulo: `${o.id} entrou em ${o.status}`,
          detalhe: o.titulo,
          visao: o.status === 'bloqueada' ? 'ordens' : 'revisao',
          lido: false,
        });
      }
    }

    refAnterior.current = { projeto: slug, nos: nosMap, ordens: ordensMap, aprs: aprsSet };

    if (novos.length > 0) {
      setAlertasSessao(curr => [...novos, ...curr].slice(0, 25));
      if (somAtivo) tocarSinoDiscreto();
      if (notifNavAtiva) {
        notificarNavegador(novos[0].titulo, novos[0].detalhe);
      }
    }
  }, [estado, somAtivo, notifNavAtiva]);

  useEffect(() => {
    const total = naoLidas + pendentesApr;
    document.title = total > 0 ? `(${total}) Vitral 3.0` : 'Vitral 3.0 — Centro de Comando';
  }, [naoLidas, pendentesApr]);

  async function alternarFavorito(item: Omit<FavoritoProjeto, 'criadoEm'>) {
    if (!estado) return;
    try {
      const res = await alternarFavoritoApi(estado.manifesto.projeto.slug, item);
      const adicionado = res.preferencias.favoritos.some(f => f.id === item.id);
      notificar(adicionado ? `Fixado nos favoritos: ${item.titulo}` : `Removido dos favoritos: ${item.titulo}`);
      await carregar(estado.manifesto.projeto.slug);
    } catch (e) {
      notificar(`Erro nos favoritos: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function abrirFavorito(fav: FavoritoProjeto) {
    if (fav.tipo === 'documento') {
      if (estado) {
        setDocPopupAlvo({ slugProjeto: estado.manifesto.projeto.slug, favorito: fav });
      }
    } else if (fav.tipo === 'ordem') {
      setOrdemInicialId(fav.alvo);
      setVisao('ordens');
    } else {
      setRepoInicialNome(fav.alvo);
      setVisao('git');
    }
  }

  function abrirDocumentoGrafo(doc: NoGrafoConhecimento, slugAlvo?: string) {
    const slugResolvido = slugAlvo || estado?.manifesto.projeto.slug;
    if (!slugResolvido) return;
    setDocPopupAlvo({
      slugProjeto: slugResolvido,
      favorito: {
        id: doc.id,
        tipo: 'documento',
        titulo: doc.titulo,
        subtitulo: doc.caminhoRelativo,
        alvo: doc.id,
        origemIdx: doc.origemIdx,
        criadoEm: new Date().toISOString(),
      },
    });
  }

  function atualizarCustomizacao(parcial: Partial<ConfigCustomizacao>) {
    setCustomizacao(curr => {
      const prox = { ...curr, ...parcial };
      salvarCustomizacao(prox);
      return prox;
    });
  }

  function restaurarCustomizacao() {
    const padrao = { ...CUSTOMIZACAO_PADRAO };
    setCustomizacao(padrao);
    salvarCustomizacao(padrao);
    notificar('Preferências visuais restauradas');
  }

  useEffect(() => {
    aplicarCustomizacaoNoDocumento(customizacao);
  }, [customizacao]);

  useEffect(() => {
    if (customizacao.abasOcultas.includes(visao)) {
      setVisao('torre');
    }
  }, [customizacao.abasOcultas, visao]);

  async function alternarNotifNavegador() {
    if (notifNavAtiva) {
      setNotifNavAtiva(false);
      try {
        localStorage.setItem('vitral.notif.nav', 'false');
      } catch {
      }
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      notificar('Navegador não suporta Notification API');
      return;
    }
    const perm =
      window.Notification.permission === 'granted'
        ? 'granted'
        : await window.Notification.requestPermission();
    const ok = perm === 'granted';
    setNotifNavAtiva(ok);
    try {
      localStorage.setItem('vitral.notif.nav', ok ? 'true' : 'false');
    } catch {
    }
    notificar(ok ? 'Notificações do navegador ativadas' : 'Permissão de notificação negada');
  }

  function alternarSom() {
    const prox = !somAtivo;
    setSomAtivo(prox);
    try {
      localStorage.setItem('vitral.notif.som', prox ? 'true' : 'false');
    } catch {
    }
    if (prox) tocarSinoDiscreto();
  }

  const nosLista = estado?.registro.nos ?? [];
  const swarmsVinculados = swarms.filter(s =>
    nosLista.some(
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

  const visoesVisiveis = VISOES.filter(v => !customizacao.abasOcultas.includes(v.id));
  const ehHudFlutuante = customizacao.estiloHud === 'flutuante';
  const ehHudCompacta = customizacao.estiloHud === 'compacta';
  const widgets = customizacao.hudWidgets;

  const totalAtivosGlobal = projetosVivos.reduce((acc, p) => acc + p.runningCount, 0);
  const totalOrdGlobal = projetosVivos.reduce((acc, p) => acc + p.ordensAtivas, 0);
  const totalAprGlobal = projetosVivos.reduce((acc, p) => acc + p.pendentesApr, 0);
  let entradaHojeHud = 0;
  let cacheHojeHud = 0;
  const fonteTokensHud = projetosVivos.length > 0 ? projetosVivos.flatMap(p => p.nos) : nosLista;
  for (const n of fonteTokensHud) {
    entradaHojeHud += n.tokens?.entradaHoje ?? 0;
    cacheHojeHud += n.tokens?.cacheLeituraHoje ?? 0;
  }
  const taxaCacheHud =
    entradaHojeHud + cacheHojeHud > 0 ? Math.round((cacheHojeHud / (entradaHojeHud + cacheHojeHud)) * 100) : 0;

  function renderBadgeVisao(id: VisaoAtiva): ReactElement | null {
    if (id === 'aprovacoes' && pendentesApr > 0) {
      return (
        <span className="font-mono-vitral text-[11px] px-1.5 rounded-full bg-v-crimson text-v-ivory">
          {pendentesApr}
        </span>
      );
    }
    if (id === 'ordens' && ordensAtivas > 0) {
      return (
        <span className="font-mono-vitral text-[11px] px-1.5 rounded bg-v-elev text-v-muted">
          {ordensAtivas}
        </span>
      );
    }
    if (id === 'revisao' && pendentesRevisao > 0) {
      return (
        <span className="font-mono-vitral text-[11px] px-1.5 rounded bg-v-elev border border-v-accent-dim/60 text-v-accent">
          {pendentesRevisao}
        </span>
      );
    }
    if (id === 'swarm') {
      return (
        <span
          className={`font-mono-vitral text-[11px] px-1.5 rounded-full ${
            swarmsParaKpi.length > 0
              ? 'bg-v-ok/15 border border-v-ok/40 text-v-ok'
              : 'text-v-dim'
          }`}
        >
          {swarmsParaKpi.length > 0 ? `${swarmWorking}/${swarmTotal}` : 'off'}
        </span>
      );
    }
    return null;
  }

  return (
    <div
      className={`h-screen w-screen overflow-hidden flex flex-col bg-v-bg text-v-ivory ${
        customizacao.animacoes === 'minimas' ? 'vitral-reduced-motion' : ''
      }`}
    >
      {customizacao.modoZen && (
        <div className="fixed top-3 right-3 z-40 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCmdkAberto(true)}
            className="vitral-focus px-2.5 py-1 rounded-full border border-v-border bg-v-surface/90 backdrop-blur text-[11px] font-mono-vitral text-v-muted hover:border-v-accent-dim hover:text-v-ivory shadow-lg"
          >
            Ctrl+K
          </button>
          <button
            type="button"
            onClick={() => atualizarCustomizacao({ modoZen: false })}
            className="vitral-focus px-3 py-1 rounded-full border border-v-accent-dim bg-v-card/95 backdrop-blur text-xs text-v-accent hover:border-v-accent shadow-lg"
          >
            Sair do Zen [Z]
          </button>
        </div>
      )}

      {!customizacao.modoZen && (
        <header
          className={
            ehHudFlutuante
              ? 'shrink-0 z-30 px-3 sm:px-4 pt-2 pb-1.5 flex flex-col gap-1.5 items-center bg-transparent'
              : 'shrink-0 z-30 border-b border-v-subtle bg-v-surface/95 backdrop-blur'
          }
        >
          <div
            className={
              ehHudFlutuante
                ? 'w-full px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 rounded-3xl xl:rounded-full v-hud-island'
                : `px-3 sm:px-5 ${ehHudCompacta ? 'py-1' : 'py-1.5'} flex flex-wrap items-center justify-between gap-2 border-b border-v-subtle`
            }
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="flex items-center gap-2 pr-2 border-r border-v-subtle">
                <div className="w-7 h-7 shrink-0 rounded-full border border-v-accent/70 bg-v-card/80 flex items-center justify-center shadow-[0_0_14px_rgba(var(--v-accent-rgb),var(--v-glow-alpha))]">
                  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
                    <path
                      d="M12 2L20 9L12 22L4 9L12 2Z"
                      stroke="var(--v-gold)"
                      strokeWidth="1.5"
                      fill="var(--v-blood)"
                      fillOpacity="0.65"
                    />
                    <path d="M12 2V22M4 9H20M8.5 5.5L12 9L15.5 5.5" stroke="var(--v-gold)" strokeWidth="1.1" />
                  </svg>
                </div>
                <span className="font-serif-vitral text-sm tracking-[0.2em] text-v-accent font-semibold">
                  VITRAL
                </span>
                <span className="font-mono-vitral text-[10px] px-1.5 py-0.5 rounded-full bg-v-elev/90 border border-v-accent-dim/60 text-v-accent">
                  3.0
                </span>
              </div>

              {widgets.mostrarBarraProjetos && (
              <div data-projeto-popover="true" className="relative flex items-center gap-1">
                {projetos.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setAttachAberto(true)}
                    className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-v-border hover:border-v-accent-dim bg-v-card text-xs text-v-muted"
                  >
                    Nenhum projeto
                  </button>
                ) : (
                  <div
                    role="group"
                    aria-label="Seletor rápido de projetos"
                    className="inline-flex items-center p-0.5 rounded-lg border border-v-border bg-v-card/85 gap-0.5"
                  >
                    {projetos.length > 1 && (
                      <button
                        type="button"
                        title="Ver todos os projetos na Torre (Alt+0)"
                        onClick={() => {
                          setVisao('torre');
                          setVerTodosProjetos(true);
                        }}
                        className={`vitral-focus inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs transition-colors ${
                          visao === 'torre' && verTodosProjetos
                            ? existeProjetoCore
                              ? 'bg-v-elev text-v-accent border border-v-accent font-medium shadow-[0_0_12px_rgba(226,186,93,0.18)]'
                              : 'bg-v-elev text-v-accent border border-v-accent-dim/70 font-medium'
                            : 'border border-transparent text-v-muted hover:text-v-ivory hover:bg-v-surface/70'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            projetosVivos.some(pv => pv.runningCount > 0) ? 'bg-v-ok v-pulse-dot' : 'bg-v-dim'
                          }`}
                        />
                        <span>{existeProjetoCore ? '◆ Todos' : 'Todos'}</span>
                      </button>
                    )}

                    {[...projetos]
                      .sort(
                        (a, b) =>
                          Number(Boolean(b.ehCore || vivoPorSlug.get(b.slug)?.ehCore)) -
                          Number(Boolean(a.ehCore || vivoPorSlug.get(a.slug)?.ehCore)),
                      )
                      .slice(0, 4)
                      .map((p, idx) => {
                      const vivo = vivoPorSlug.get(p.slug);
                      const ehCore = Boolean(p.ehCore || vivo?.ehCore);
                      const isAtivo = p.slug === snapshot?.projetoAtivo && !(visao === 'torre' && verTodosProjetos);
                      const running = vivo?.runningCount ?? 0;
                      const apr = vivo?.pendentesApr ?? 0;
                      return (
                        <button
                          key={p.slug}
                          type="button"
                          title={`${ehCore ? '[CORE] ' : ''}${p.nome} (${p.repositorios.length} repo · Alt+${idx + 1})`}
                          onClick={() => {
                            if (p.slug === snapshot?.projetoAtivo) {
                              setVerTodosProjetos(false);
                              setPopoverAberto(false);
                            } else {
                              trocarProjeto(p.slug);
                            }
                          }}
                          className={`vitral-focus inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs transition-colors max-w-[155px] ${
                            isAtivo
                              ? ehCore
                                ? 'bg-v-elev text-v-accent border border-v-accent font-medium'
                                : 'bg-v-elev text-v-ivory border border-v-accent-dim/70 font-medium'
                              : 'border border-transparent text-v-muted hover:text-v-ivory hover:bg-v-surface/70'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              running > 0
                                ? 'bg-v-ok v-pulse-dot'
                                : apr > 0
                                  ? 'bg-v-err'
                                  : isAtivo || ehCore
                                    ? 'bg-v-accent'
                                    : 'bg-v-dim'
                            }`}
                          />
                          {ehCore && <span className="text-[10px] text-v-accent shrink-0">◆</span>}
                          <span className="truncate">{p.nome}</span>
                          {running > 0 && (
                            <span className="font-mono-vitral text-[10px] px-1 rounded bg-v-ok/15 text-v-ok shrink-0">
                              {running}
                            </span>
                          )}
                          {apr > 0 && (
                            <span className="font-mono-vitral text-[10px] px-1 rounded bg-v-crimson/80 text-v-ivory shrink-0">
                              {apr}
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {projetos.length > 4 && (
                      <button
                        type="button"
                        title="Mais projetos"
                        onClick={() => setPopoverAberto(v => !v)}
                        className="vitral-focus px-2 py-0.5 rounded-md font-mono-vitral text-[11px] text-v-muted hover:text-v-accent hover:bg-v-surface/70"
                      >
                        +{projetos.length - 4} ▾
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  title="Anexar novo projeto"
                  aria-label="Anexar novo projeto"
                  onClick={() => setAttachAberto(true)}
                  className="vitral-focus inline-flex items-center justify-center w-6 h-6 rounded-md border border-v-subtle hover:border-v-accent-dim bg-v-card/75 text-xs text-v-muted hover:text-v-accent"
                >
                  +
                </button>

                {popoverAberto && (
                  <div className="absolute left-0 top-full mt-1.5 w-80 rounded-lg border border-v-accent-dim bg-v-surface shadow-2xl z-50 overflow-hidden">
                    <div className="p-2.5 border-b border-v-subtle bg-v-card">
                      <input
                        type="search"
                        value={buscaProjeto}
                        onChange={e => setBuscaProjeto(e.target.value)}
                        placeholder="Filtrar projetos..."
                        className="vitral-focus w-full bg-v-bg border border-v-border rounded px-2.5 py-1.5 text-xs text-v-ivory"
                      />
                    </div>
                    <div className="max-h-60 overflow-y-auto vitral-scroll p-1.5 space-y-1">
                      {projetos
                        .filter(p => p.nome.toLowerCase().includes(buscaProjeto.toLowerCase()))
                        .map(p => {
                          const vivo = vivoPorSlug.get(p.slug);
                          return (
                            <button
                              key={p.slug}
                              type="button"
                              onClick={() => trocarProjeto(p.slug)}
                              className={`vitral-focus w-full text-left px-2.5 py-2 rounded flex items-center justify-between gap-2 ${
                                p.slug === snapshot?.projetoAtivo
                                  ? 'bg-v-elev border border-v-accent-dim/70'
                                  : 'hover:bg-v-card border border-transparent'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-v-ivory truncate">{p.nome}</div>
                                <div className="font-mono-vitral text-xs text-v-dim truncate">
                                  {p.repositorios.join(', ')}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {(vivo?.runningCount ?? 0) > 0 && (
                                  <span className="font-mono-vitral text-[10px] text-v-ok">
                                    {vivo?.runningCount} ON
                                  </span>
                                )}
                                {p.slug === snapshot?.projetoAtivo && (
                                  <span className="text-xs text-v-accent">Ativo</span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                    </div>
                    <div className="p-2 border-t border-v-subtle bg-v-card flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setPopoverAberto(false);
                          setAttachAberto(true);
                        }}
                        className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev text-xs text-v-accent"
                      >
                        + Anexar projeto
                      </button>
                    </div>
                  </div>
                )}
              </div>
              )}

              <button
                type="button"
                onClick={() => setCmdkAberto(true)}
                className="vitral-focus inline-flex items-center gap-2 px-2.5 py-1 rounded-full border border-v-subtle bg-v-card/65 hover:border-v-accent-dim/70 text-xs text-v-dim"
              >
                <span className="hidden md:inline">Comandos...</span>
                <kbd className="font-mono-vitral text-[10px] px-1.5 rounded-full bg-v-surface border border-v-border text-v-muted">
                  Ctrl+K
                </kbd>
              </button>

              {estado && favoritos.length > 0 && customizacao.posicaoFavoritos === 'hover-topo' && (
                <div
                  className="relative"
                  onMouseEnter={() => setFavHoverAberto(true)}
                  onMouseLeave={() => setFavHoverAberto(false)}
                >
                  <button
                    type="button"
                    title="Documentos favoritados"
                    aria-label="Documentos favoritados"
                    onClick={() => setFavHoverAberto(v => !v)}
                    className="vitral-focus inline-flex items-center gap-1 px-2 py-1 rounded-md border border-v-subtle hover:border-v-accent-dim bg-v-card/75 text-xs text-v-accent"
                  >
                    <span>★</span>
                    <span className="font-mono-vitral text-[11px]">{favoritos.length}</span>
                  </button>
                  {favHoverAberto && (
                    <div className="v-fade-slide absolute left-0 mt-1 w-72 rounded-lg border border-v-accent-dim bg-v-surface shadow-2xl z-50 p-1.5 space-y-1">
                      {favoritos.map(fav => (
                        <div
                          key={fav.id}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-v-card text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setFavHoverAberto(false);
                              abrirFavorito(fav);
                            }}
                            className="vitral-focus text-left text-v-ivory hover:text-v-accent truncate flex-1"
                          >
                            ★ {fav.titulo}
                          </button>
                          <button
                            type="button"
                            title="Remover favorito"
                            onClick={() => alternarFavorito(fav)}
                            className="vitral-focus text-v-dim hover:text-v-err px-1"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs flex-wrap">
              {(widgets.mostrarContadoresProjetos || widgets.mostrarTelemetriaTokens || widgets.mostrarRelogio) && (
                <div className="hidden lg:inline-flex items-center gap-2 px-3 py-1 rounded-full border border-v-subtle bg-v-card/65 font-mono-vitral text-[11px] text-v-muted">
                  {widgets.mostrarContadoresProjetos && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className={totalAtivosGlobal > 0 ? 'text-v-ok font-medium' : 'text-v-ivory'}>
                        {totalAtivosGlobal} on
                      </span>
                      <span className="text-v-dim">·</span>
                      <span>{totalOrdGlobal} ORD</span>
                      <span className="text-v-dim">·</span>
                      <span className={totalAprGlobal > 0 ? 'text-v-err font-medium' : 'text-v-dim'}>
                        {totalAprGlobal} APR
                      </span>
                    </span>
                  )}
                  {widgets.mostrarContadoresProjetos && (widgets.mostrarTelemetriaTokens || widgets.mostrarRelogio) && (
                    <span className="text-v-border">|</span>
                  )}
                  {widgets.mostrarTelemetriaTokens && (
                    <span className="inline-flex items-center gap-1">
                      <span className="text-v-accent">{formatarTokensCurtos(entradaHojeHud)}</span>
                      <span className="text-v-ok">({taxaCacheHud}%)</span>
                    </span>
                  )}
                  {widgets.mostrarTelemetriaTokens && widgets.mostrarRelogio && (
                    <span className="text-v-border">|</span>
                  )}
                  {widgets.mostrarRelogio && <span className="text-v-ivory">{horaAtual}</span>}
                </div>
              )}

              <button
                type="button"
                disabled={!estado}
                title={
                  sseAtivo
                    ? 'Stream SSE ativo · Clique para abrir Fontes & Conexão'
                    : 'Sincronização em espera · Clique para abrir Fontes & Conexão'
                }
                onClick={() => estado && setFontesAberto(true)}
                className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-v-subtle hover:border-v-accent-dim bg-v-card/75 font-mono-vitral text-[11px] text-v-muted hover:text-v-ivory disabled:opacity-60"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${sseAtivo ? 'bg-v-ok v-pulse-dot' : 'bg-v-accent'}`} />
                <span>{estado ? estado.registro.ultimaVersaoRegras : sseAtivo ? 'SSE' : 'Sync'}</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  aria-label="Notificações"
                  title="Notificações"
                  onClick={() => setSinoAberto(v => !v)}
                  className={`vitral-focus inline-flex items-center gap-1.5 px-2 py-1 rounded-full border ${
                    naoLidas > 0
                      ? 'border-v-accent-dim bg-v-elev text-v-accent'
                      : 'border-v-subtle bg-transparent text-v-muted hover:text-v-ivory hover:border-v-border'
                  }`}
                >
                  <svg
                    viewBox="0 0 20 20"
                    className="w-3.5 h-3.5 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M10 3a4.2 4.2 0 0 0-4.2 4.2v2.6c0 .8-.3 1.5-.8 2.1L3.8 13.3V14.5h12.4v-1.2l-1.2-1.4c-.5-.6-.8-1.3-.8-2.1V7.2A4.2 4.2 0 0 0 10 3Z" />
                    <path d="M8.3 15.8a1.8 1.8 0 0 0 3.4 0" />
                  </svg>
                  {naoLidas > 0 && (
                    <span className="font-mono-vitral text-[11px] px-1.5 rounded-full bg-v-crimson text-v-ivory leading-tight">
                      {naoLidas}
                    </span>
                  )}
                </button>

              {sinoAberto && (
                <div className="v-fade-slide absolute right-0 mt-1.5 w-80 rounded-lg border border-v-accent-dim bg-v-surface shadow-2xl z-50 overflow-hidden text-xs">
                  <div className="px-3.5 py-2.5 border-b border-v-subtle bg-v-card flex items-center justify-between">
                    <span className="font-serif-vitral text-v-accent">Notificações</span>
                    {alertasSessao.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAlertasSessao(curr => curr.map(a => ({ ...a, lido: true })))}
                        className="vitral-focus text-v-dim hover:text-v-accent"
                      >
                        Marcar lidas
                      </button>
                    )}
                  </div>
                  <div className="px-3.5 py-2 border-b border-v-subtle flex flex-col gap-1.5 bg-v-bg/60">
                    <button
                      type="button"
                      onClick={alternarNotifNavegador}
                      className="vitral-focus flex items-center justify-between text-left"
                    >
                      <span className="text-v-muted">Alertas no navegador</span>
                      <span className={`font-mono-vitral ${notifNavAtiva ? 'text-v-ok' : 'text-v-dim'}`}>
                        {notifNavAtiva ? 'Ativo' : 'Ativar'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={alternarSom}
                      className="vitral-focus flex items-center justify-between text-left"
                    >
                      <span className="text-v-muted">Som discreto</span>
                      <span className={`font-mono-vitral ${somAtivo ? 'text-v-ok' : 'text-v-dim'}`}>
                        {somAtivo ? 'Ativo' : 'Mudo'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSinoAberto(false);
                        setRemotoAberto(true);
                      }}
                      className="vitral-focus flex items-center justify-between text-left pt-1 border-t border-v-subtle"
                    >
                      <span className="text-v-accent">Acesso Remoto &amp; Push (PWA)</span>
                      <span className="font-mono-vitral text-v-dim">→</span>
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto vitral-scroll p-2 space-y-1.5">
                    {alertasSessao.length === 0 ? (
                      <div className="text-center text-v-dim py-4">
                        Sem transições recentes nesta sessão.
                      </div>
                    ) : (
                      alertasSessao.map(al => (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => {
                            setAlertasSessao(curr => curr.map(x => (x.id === al.id ? { ...x, lido: true } : x)));
                            setVisao(al.visao);
                            setSinoAberto(false);
                          }}
                          className={`vitral-focus w-full text-left p-2 rounded border ${
                            al.lido ? 'border-v-subtle bg-v-card/50' : 'border-v-accent-dim/60 bg-v-card'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-v-ivory truncate">{al.titulo}</span>
                            <span className="font-mono-vitral text-[10px] text-v-dim">{al.hora}</span>
                          </div>
                          <div className="text-[11px] text-v-muted truncate mt-0.5">{al.detalhe}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setVisao('aprovacoes')}
              className={`vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-mono-vitral text-[11px] ${
                pendentesApr > 0
                  ? 'border-v-crimson bg-v-blood/80 text-v-ivory font-medium'
                  : 'border-v-subtle bg-transparent text-v-dim hover:text-v-ivory hover:border-v-border'
              }`}
            >
              {pendentesApr > 0 && <span className="w-1.5 h-1.5 rounded-full bg-v-err v-pulse-dot" />}
              <span>{pendentesApr} APR</span>
            </button>

            {widgets.mostrarBotaoTmux && (
              <button
                type="button"
                title="Terminal tmux embarcado"
                aria-label="Terminal tmux"
                onClick={() => setTerminalAberto(true)}
                className="vitral-focus hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-v-subtle hover:border-v-accent-dim bg-v-card/70 font-mono-vitral text-[11px] text-v-muted hover:text-v-ivory"
              >
                <span>tmux</span>
              </button>
            )}

            {widgets.mostrarBotaoPwa && (
              <button
                type="button"
                title="Acesso Remoto & Push Mobile (PWA)"
                aria-label="Acesso Remoto e PWA"
                onClick={() => setRemotoAberto(true)}
                className="vitral-focus hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-v-subtle hover:border-v-accent-dim bg-v-card/70 font-mono-vitral text-[11px] text-v-muted hover:text-v-ivory"
              >
                <span>PWA</span>
              </button>
            )}

            <button
              type="button"
              title="Abrir Central de Comando Mobile"
              aria-label="Abrir Central de Comando Mobile"
              onClick={() => setComandoMobileAberto(true)}
              className="vitral-focus inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-v-accent-dim bg-v-elev/90 hover:bg-v-accent/20 text-v-accent font-medium"
            >
              <span className="text-[11px]">⚡</span>
              <span className="hidden sm:inline font-mono-vitral text-[11px]">Comando</span>
            </button>

            <button
              type="button"
              title="Modo contemplativo Catedral Cósmica (C)"
              aria-label="Abrir modo Catedral Cósmica"
              onClick={() => setModoCatedral(true)}
              className="vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-v-subtle hover:border-v-accent-dim bg-v-card/70 text-v-muted hover:text-v-accent"
            >
              <span className="text-[11px]">❖</span>
              <span className="hidden sm:inline font-serif-vitral text-[11px] tracking-wider">Catedral</span>
            </button>

            <button
              type="button"
              title="Abrir Studio UI (Ctrl+,)"
              aria-label="Customizar interface"
              onClick={() => setCustomizacaoAberta(true)}
              className="vitral-focus inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-v-accent/60 bg-v-accent/10 hover:bg-v-accent/20 text-v-accent font-medium"
            >
              <span className="text-[11px]">✦</span>
              <span className="font-mono-vitral text-[11px]">Studio UI</span>
            </button>

            <button
              type="button"
              title="Modo Foco / Zen (Z)"
              aria-label="Alternar Modo Foco / Zen"
              onClick={() => atualizarCustomizacao({ modoZen: true })}
              className="vitral-focus hidden sm:inline-flex items-center justify-center p-1.5 rounded-full border border-v-subtle bg-transparent text-v-dim hover:text-v-ivory hover:border-v-border"
            >
              <svg
                viewBox="0 0 20 20"
                className="w-3.5 h-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3.5 7.5V4h3.5M13 4h3.5v3.5M16.5 12.5V16H13M7 16H3.5v-3.5" />
              </svg>
            </button>
          </div>
        </div>

          {customizacao.modoNavegacao === 'abas-topo' && (
            <nav
              role="tablist"
              aria-label="Visões principais"
              className={
                ehHudFlutuante
                  ? 'max-w-full px-1 py-1 flex items-center gap-0.5 overflow-x-auto v-scroll-hidden rounded-full v-hud-island'
                  : 'px-3 sm:px-4 pt-1.5 flex items-center gap-0.5 overflow-x-auto v-scroll-hidden'
              }
            >
              {visoesVisiveis.map(v => {
                const ativo = visao === v.id;
                const badge = renderBadgeVisao(v.id);
                return (
                  <button
                    key={v.id}
                    type="button"
                    role="tab"
                    aria-selected={ativo}
                    title={`${v.label} (atalho ${v.shortcut})`}
                    onClick={() => setVisao(v.id)}
                    className={
                      ehHudFlutuante
                        ? `vitral-focus inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium whitespace-nowrap rounded-full border transition-all shrink-0 ${
                            ativo
                              ? 'bg-v-elev border-v-accent/70 text-v-accent shadow-[0_0_14px_rgba(var(--v-accent-rgb),var(--v-glow-alpha))]'
                              : 'bg-transparent border-transparent text-v-muted hover:text-v-ivory hover:bg-v-card/70'
                          }`
                        : `vitral-focus inline-flex items-center gap-1 px-2 ${ehHudCompacta ? 'py-1.5' : 'py-2'} text-xs font-medium whitespace-nowrap rounded-t-md border border-b-0 transition-colors shrink-0 ${
                            ativo
                              ? 'bg-v-bg border-v-accent-dim/80 text-v-accent'
                              : 'bg-transparent border-transparent text-v-muted hover:text-v-ivory hover:bg-v-card/70'
                          }`
                    }
                  >
                    <svg
                      viewBox="0 0 20 20"
                      className="w-3.5 h-3.5 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {v.icon}
                    </svg>
                    <span>{v.label}</span>
                    {badge}
                    {customizacao.mostrarAtalhosAbas && (
                      <span className="hidden 2xl:inline font-mono-vitral text-[10px] text-v-dim">
                        [{v.shortcut}]
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {estado && favoritos.length > 0 && customizacao.posicaoFavoritos === 'barra-topo' && (
            <div className="px-3 sm:px-5 py-1.5 border-t border-v-subtle bg-v-bg/70 flex items-center gap-1.5 overflow-x-auto vitral-scroll text-xs">
              <span className="font-mono-vitral text-[11px] text-v-accent shrink-0 mr-1">★ Favoritos:</span>
              {favoritos.map(fav => (
                <div
                  key={fav.id}
                  className="group inline-flex items-center gap-1 rounded-full border border-v-border hover:border-v-accent-dim bg-v-card px-2.5 py-0.5 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => abrirFavorito(fav)}
                    className="vitral-focus text-v-ivory hover:text-v-accent max-w-[180px] truncate"
                  >
                    {fav.titulo}
                  </button>
                  <button
                    type="button"
                    title="Remover favorito"
                    onClick={() => alternarFavorito(fav)}
                    className="vitral-focus text-v-dim hover:text-v-err pl-0.5"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </header>
      )}

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {!customizacao.modoZen && customizacao.modoNavegacao === 'rail-lateral' && (
          <aside
            role="navigation"
            aria-label="Navegação lateral"
            className="w-14 hover:w-56 transition-all duration-200 border-r border-v-subtle bg-v-surface/95 flex flex-col py-2 px-2 gap-1 overflow-y-auto overflow-x-hidden group shrink-0"
          >
            {visoesVisiveis.map(v => {
              const ativo = visao === v.id;
              const badge = renderBadgeVisao(v.id);
              return (
                <button
                  key={v.id}
                  type="button"
                  title={`${v.label} [${v.shortcut}]`}
                  onClick={() => setVisao(v.id)}
                  className={`vitral-focus w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-md border text-xs transition-colors shrink-0 ${
                    ativo
                      ? 'bg-v-elev border-v-accent-dim text-v-accent font-medium'
                      : 'bg-transparent border-transparent text-v-muted hover:text-v-ivory hover:bg-v-card'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <svg
                      viewBox="0 0 20 20"
                      className="w-4 h-4 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {v.icon}
                    </svg>
                    <span className="truncate opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                      {v.label}
                    </span>
                  </span>
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 shrink-0">
                    {badge}
                  </span>
                </button>
              );
            })}
          </aside>
        )}

        <main
          className={
            visao === 'torre'
              ? 'flex-1 min-w-0 min-h-0 overflow-hidden flex flex-col relative'
              : 'flex-1 min-w-0 min-h-0 overflow-y-auto vitral-scroll px-3 sm:px-5 py-4'
          }
        >
        {erroCarga && (
          <div className="mx-3 mt-3 mb-2 p-3 rounded-lg border border-v-crimson bg-v-blood/60 text-xs text-v-err flex items-center justify-between gap-2 shrink-0">
            <span>Falha ao consultar sidecar: {erroCarga}</span>
            <button
              type="button"
              onClick={() => carregar()}
              className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-card text-v-accent"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {!estado && visao === 'swarm' ? (
          <div className="max-w-[1600px] w-full mx-auto">
            <SwarmView
              nomeProjeto="Sessões Ativas"
              swarms={swarms}
              swarmSelecionadoId={swarmId}
              aoSelecionarSwarm={id => setSwarmId(id)}
            />
          </div>
        ) : !estado ? (
          <section className="max-w-2xl mx-auto py-12 px-4">
            <div className="bg-v-surface border border-v-accent-dim/70 rounded-lg p-6 text-center space-y-4">
              <h1 className="font-serif-vitral text-xl text-v-accent tracking-wider">Vitral 3.0 Pronto para Operar</h1>
              <p className="text-xs text-v-muted">
                Nenhum projeto foi anexado ainda neste ambiente. Anexe um repositório existente pela interface ou rode{' '}
                <code className="font-mono-vitral text-v-accent">vitral attach --caminho .</code> no terminal.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAttachAberto(true)}
                  className="vitral-focus px-4 py-2 rounded border border-v-accent-dim bg-v-crimson hover:bg-v-crimson text-xs font-medium text-v-ivory"
                >
                  + Anexar projeto do disco
                </button>
                {swarms.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setVisao('swarm')}
                    className="vitral-focus px-4 py-2 rounded border border-v-accent-dim bg-v-elev hover:bg-v-elev text-xs font-medium text-v-accent"
                  >
                    Ver Swarms ativos agora ({swarms.length})
                  </button>
                )}
              </div>
            </div>
          </section>
        ) : visao === 'torre' && verTodosProjetos && projetosVivos.length > 0 ? (
          <TorreTodosView
            projetosVivos={projetosVivos}
            projetoAtivoSlug={snapshot?.projetoAtivo ?? null}
            swarms={snapshot?.swarmsTodos ?? swarms}
            customizacao={customizacao}
            aoAlterarCustomizacao={atualizarCustomizacao}
            aoAbrirDocumento={(slug, doc) => abrirDocumentoGrafo(doc, slug)}
            aoNotificar={notificar}
            aoAtualizar={() => carregar()}
            aoAbrirProjeto={(slug, focarNo) => {
              if (slug !== snapshot?.projetoAtivo) {
                trocarProjeto(slug, { focarNo });
              } else {
                setVerTodosProjetos(false);
                if (focarNo) setFocarNoId(focarNo);
              }
            }}
            aoVoltarTorreIndividual={() => setVerTodosProjetos(false)}
          />
        ) : visao === 'torre' ? (
          <TorreView
            estado={estado}
            swarms={swarms}
            customizacao={customizacao}
            aoAlterarCustomizacao={atualizarCustomizacao}
            aoAbrirPerfisEsforco={() => setPerfisEsforcoAberto(true)}
            aoAbrirDocumento={doc => abrirDocumentoGrafo(doc, estado.manifesto.projeto.slug)}
            totalProjetos={projetos.length}
            aoVerTodosProjetos={() => setVerTodosProjetos(true)}
            focarNoId={focarNoId}
            aoConsumirFocoNo={() => setFocarNoId(null)}
            aoNavegar={(v, extra) => {
              if (extra?.swarmId) setSwarmId(extra.swarmId);
              setVisao(v);
            }}
            aoNotificar={notificar}
            aoAtualizar={() => carregar(estado.manifesto.projeto.slug)}
          />
        ) : (
          <div key={visao} className="v-fade-slide max-w-[1600px] w-full mx-auto">
            {visao === 'ordens' ? (
              <OrdensView
                slugProjeto={estado.manifesto.projeto.slug}
                ordens={estado.ordens}
                ordemInicialId={ordemInicialId}
                favoritosIds={favoritosIds}
                aoAlternarFavorito={alternarFavorito}
                aoNotificar={notificar}
              />
            ) : visao === 'revisao' ? (
              <RevisaoView
                slugProjeto={estado.manifesto.projeto.slug}
                ordens={estado.ordens}
                preferencias={estado.preferencias}
                aoNavegar={(v, extra) => {
                  if (extra?.repoNome) setRepoInicialNome(extra.repoNome);
                  setVisao(v);
                }}
                aoNotificar={notificar}
                aoAtualizar={() => carregar(estado.manifesto.projeto.slug)}
              />
            ) : visao === 'aprovacoes' ? (
              <AprovacoesView
                slugProjeto={estado.manifesto.projeto.slug}
                aprovacoes={estado.aprovacoes}
                aoNotificar={notificar}
                aoAtualizar={() => carregar(estado.manifesto.projeto.slug)}
              />
            ) : visao === 'evidencias' ? (
              <EvidenciasView
                slugProjeto={estado.manifesto.projeto.slug}
                ambientes={estado.ambientes}
                evidencias={estado.evidencias}
              />
            ) : visao === 'mural' ? (
              <MuralView
                slugProjeto={estado.manifesto.projeto.slug}
                versaoVigente={estado.registro.ultimaVersaoRegras}
                nos={estado.registro.nos}
                mural={estado.mural}
                changelog={estado.changelog}
                aoNotificar={notificar}
                aoAtualizar={() => carregar(estado.manifesto.projeto.slug)}
              />
            ) : visao === 'git' ? (
              <GitRadarView
                slugProjeto={estado.manifesto.projeto.slug}
                repoInicialNome={repoInicialNome}
                favoritosIds={favoritosIds}
                aoAlternarFavorito={alternarFavorito}
                aoNotificar={notificar}
              />
            ) : visao === 'biblioteca' ? (
              <BibliotecaView
                slugProjeto={estado.manifesto.projeto.slug}
                docInicialId={docInicialId}
                favoritosIds={favoritosIds}
                aoAlternarFavorito={alternarFavorito}
                aoNotificar={notificar}
                aoAbrirFontes={() => setFontesAberto(true)}
              />
            ) : visao === 'finops' ? (
              <FinOpsView
                slugProjeto={estado.manifesto.projeto.slug}
                nomeProjeto={estado.manifesto.projeto.nome}
                aoNotificar={notificar}
              />
            ) : (
              <SwarmView
                nomeProjeto={estado.manifesto.projeto.nome}
                swarms={swarms}
                swarmSelecionadoId={swarmId}
                aoSelecionarSwarm={id => setSwarmId(id)}
              />
            )}
          </div>
        )}
        </main>
      </div>

      <CommandPalette
        aberto={cmdkAberto}
        visoes={visoesVisiveis.map(v => ({ id: v.id, label: v.label, shortcut: v.shortcut }))}
        estado={estado}
        projetos={projetos}
        projetoAtivoSlug={snapshot?.projetoAtivo ?? null}
        favoritos={favoritos}
        customizacao={customizacao}
        aoFechar={() => setCmdkAberto(false)}
        aoSelecionarVisao={v => setVisao(v)}
        aoFocarNo={noId => {
          setVisao('torre');
          setFocarNoId(noId);
        }}
        aoAbrirOrdem={ordemId => {
          setOrdemInicialId(ordemId);
          setVisao('ordens');
        }}
        aoAbrirFavorito={abrirFavorito}
        aoSelecionarProjeto={trocarProjeto}
        aoAbrirCustomizacao={() => setCustomizacaoAberta(true)}
        aoAbrirPerfisEsforco={() => setPerfisEsforcoAberto(true)}
        aoAbrirAttach={() => setAttachAberto(true)}
        aoAbrirFontes={() => setFontesAberto(true)}
        aoAlterarCustomizacao={atualizarCustomizacao}
      />

      <AttachModal
        aberto={attachAberto}
        aoFechar={() => setAttachAberto(false)}
        aoNotificar={notificar}
        aoAtualizar={() => carregar()}
      />

      <AcessoRemotoModal
        aberto={remotoAberto}
        aoFechar={() => setRemotoAberto(false)}
        aoNotificar={notificar}
      />

      <TerminalTmuxModal
        aberto={terminalAberto}
        slugProjeto={estado?.manifesto.projeto.slug ?? 'global'}
        cwdPadrao={estado?.manifesto.repositorios[0]?.caminho}
        aoFechar={() => setTerminalAberto(false)}
        aoNotificar={notificar}
      />

      {!modoCatedral && (
        <ComandoMobileDrawer
          aberto={comandoMobileAberto}
          projetoAtivoSlug={snapshot?.projetoAtivo ?? null}
          aoFechar={() => setComandoMobileAberto(false)}
          aoAbrirAcessoRemoto={() => setRemotoAberto(true)}
          aoNotificar={notificar}
          aoAtualizarEstado={() => carregar(snapshot?.projetoAtivo)}
        />
      )}

      {!modoCatedral && !comandoMobileAberto && (
        <button
          type="button"
          aria-label="Abrir Comando Mobile"
          onClick={() => setComandoMobileAberto(true)}
          className="sm:hidden fixed bottom-16 right-3 z-40 w-12 h-12 rounded-full border border-v-accent bg-v-card/95 backdrop-blur text-v-accent text-lg shadow-[0_0_20px_rgba(var(--v-accent-rgb),0.32)] flex items-center justify-center active:scale-95 transition-transform"
        >
          ⚡
        </button>
      )}

      {estado && (
        <FontesModal
          aberto={fontesAberto}
          slugProjeto={estado.manifesto.projeto.slug}
          fontesAtuais={estado.manifesto.fontesExternas}
          aoFechar={() => setFontesAberto(false)}
          aoNotificar={notificar}
          aoAtualizar={() => carregar(estado.manifesto.projeto.slug)}
        />
      )}

      {estado && (
        <PerfisEsforcoModal
          aberto={perfisEsforcoAberto}
          estado={estado}
          swarms={swarms}
          aoFechar={() => setPerfisEsforcoAberto(false)}
          aoNotificar={notificar}
          aoAtualizar={() => carregar(estado.manifesto.projeto.slug)}
        />
      )}

      {!customizacao.modoZen && (
        <DockOperacao
          estado={estado}
          expandirNoHover={customizacao.dockHover}
          mostrarTelemetria={widgets.mostrarTelemetriaTokens}
          estiloHud={customizacao.estiloHud}
          aoNavegar={setVisao}
        />
      )}

      {estado && (
        <DocumentoPopupModal
          slugProjeto={docPopupAlvo?.slugProjeto ?? estado.manifesto.projeto.slug}
          favorito={docPopupAlvo?.favorito ?? null}
          aoFechar={() => setDocPopupAlvo(null)}
          aoAbrirNaBiblioteca={docId => {
            const slugAlvo = docPopupAlvo?.slugProjeto;
            setDocInicialId(docId);
            setVisao('biblioteca');
            if (slugAlvo && slugAlvo !== estado.manifesto.projeto.slug) {
              trocarProjeto(slugAlvo);
            }
          }}
        />
      )}

      <CustomizacaoDrawer
        aberto={customizacaoAberta}
        config={customizacao}
        aoAlterar={atualizarCustomizacao}
        aoRestaurar={restaurarCustomizacao}
        aoFechar={() => setCustomizacaoAberta(false)}
        aoNotificar={notificar}
      />

      {modoCatedral && (
        <CatedralCosmicaView
          projetosVivos={projetosVivos}
          projetoInicialSlug={verTodosProjetos ? null : (snapshot?.projetoAtivo ?? null)}
          swarms={snapshot?.swarmsTodos ?? swarms}
          filtroSubagentes={customizacao.filtroSubagentesTorre}
          aoSair={() => setModoCatedral(false)}
        />
      )}

      {toast && (
        <div className="fixed bottom-14 right-4 z-50 flex items-center gap-2 px-3.5 py-2.5 rounded-md border border-v-accent-dim bg-v-card text-xs text-v-ivory shadow-2xl">
          <span className="w-2 h-2 rounded-full bg-v-accent" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
