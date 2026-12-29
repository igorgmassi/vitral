import { useCallback, useEffect, useState } from 'react';
import {
  buscarStatusAuthApi,
  capturarPainelTmuxApi,
  enviarComandoMobileApi,
  enviarParaTmuxApi,
  obterStatusComandoMobileApi,
  type ModoComandoMobile,
  type StatusComandoMobile,
} from '../api';

interface Props {
  aberto: boolean;
  projetoAtivoSlug: string | null;
  aoFechar: () => void;
  aoAbrirAcessoRemoto: () => void;
  aoNotificar: (msg: string) => void;
  aoAtualizarEstado: () => void;
}

interface HistoricoComandoItem {
  id: string;
  hora: string;
  modo: ModoComandoMobile;
  projetoSlug: string;
  status: 'ok' | 'aviso' | 'erro';
  resumo: string;
}

const MODOS_UI: Array<{ id: ModoComandoMobile; label: string }> = [
  { id: 'mural', label: 'Mural' },
  { id: 'ordem', label: 'ORD' },
  { id: 'tmux', label: 'tmux' },
  { id: 'conversa', label: 'Conversa' },
];

function derivarSessaoPadrao(slug: string): string {
  const limpo = slug
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return `orch-${limpo || 'geral'}`;
}

function horaCurtaAgora(): string {
  return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function ComandoMobileDrawer({
  aberto,
  projetoAtivoSlug,
  aoFechar,
  aoAbrirAcessoRemoto,
  aoNotificar,
  aoAtualizarEstado,
}: Props) {
  const [modo, setModo] = useState<ModoComandoMobile>('mural');
  const [projetoSlug, setProjetoSlug] = useState<string>(projetoAtivoSlug ?? '');
  const [titulo, setTitulo] = useState('');
  const [comando, setComando] = useState('');
  const [para, setPara] = useState('');
  const [complexidade, setComplexidade] = useState<'baixa' | 'media' | 'alta'>('media');
  const [incluirContextPack, setIncluirContextPack] = useState(true);
  const [sessaoTmux, setSessaoTmux] = useState(() =>
    derivarSessaoPadrao(projetoAtivoSlug ?? 'geral'),
  );
  const [enviarEnter, setEnviarEnter] = useState(true);
  const [previewTmux, setPreviewTmux] = useState('');
  const [status, setStatus] = useState<StatusComandoMobile | null>(null);
  const [auth, setAuth] = useState<{ remoto: boolean; autenticado: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [historico, setHistorico] = useState<HistoricoComandoItem[]>([]);

  const carregarStatus = useCallback(async () => {
    try {
      const [st, au] = await Promise.all([
        obterStatusComandoMobileApi(),
        buscarStatusAuthApi().catch(() => null),
      ]);
      setStatus(st);
      if (au) {
        setAuth({ remoto: au.remoto, autenticado: au.autenticado });
      }
      setProjetoSlug(curr => {
        if (curr === 'todos' && modo === 'mural') return curr;
        if (curr && st.projetosDisponiveis.some(p => p.slug === curr)) return curr;
        if (projetoAtivoSlug && st.projetosDisponiveis.some(p => p.slug === projetoAtivoSlug)) {
          return projetoAtivoSlug;
        }
        return st.projetosDisponiveis[0]?.slug ?? '';
      });
    } catch (e) {
      aoNotificar(`Falha ao consultar status do comando: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [aoNotificar, modo, projetoAtivoSlug]);

  useEffect(() => {
    if (!aberto) return;
    carregarStatus();
  }, [aberto, carregarStatus]);

  useEffect(() => {
    if (!projetoSlug || projetoSlug === 'todos') return;
    setSessaoTmux(derivarSessaoPadrao(projetoSlug));
  }, [projetoSlug]);

  useEffect(() => {
    if (modo !== 'mural' && projetoSlug === 'todos') {
      const fallback = projetoAtivoSlug || status?.projetosDisponiveis[0]?.slug || '';
      setProjetoSlug(fallback);
    }
  }, [modo, projetoSlug, projetoAtivoSlug, status]);

  const capturarPreviewTmux = useCallback(async (sessao: string) => {
    const nome = sessao.trim();
    if (!nome) {
      setPreviewTmux('');
      return;
    }
    try {
      const cap = await capturarPainelTmuxApi(nome, 100);
      setPreviewTmux(cap.conteudo);
    } catch {
      setPreviewTmux('Sessão ainda não iniciada. Ela será criada automaticamente ao enviar o primeiro comando.');
    }
  }, []);

  useEffect(() => {
    if (!aberto || modo !== 'tmux' || !status?.tmuxDisponivel) return;
    const sessao = sessaoTmux.trim();
    if (!sessao) return;
    if (auth?.remoto && !auth.autenticado) {
      setPreviewTmux('Autentique este dispositivo remoto para visualizar o painel tmux.');
      return;
    }
    capturarPreviewTmux(sessao);
    const timer = setInterval(() => {
      capturarPreviewTmux(sessao);
    }, 1500);
    return () => clearInterval(timer);
  }, [aberto, modo, sessaoTmux, status?.tmuxDisponivel, auth, capturarPreviewTmux]);

  if (!aberto) return null;

  const projetosOrdenados = [...(status?.projetosDisponiveis ?? [])].sort(
    (a, b) => Number(b.ehCore) - Number(a.ehCore),
  );
  const precisaTokenRemoto = Boolean(auth?.remoto && !auth?.autenticado);
  const temSatelites = projetosOrdenados.some(p => !p.ehCore) && projetosOrdenados.some(p => p.ehCore);

  function registrarHistorico(statusItem: HistoricoComandoItem['status'], resumo: string) {
    setHistorico(curr =>
      [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          hora: horaCurtaAgora(),
          modo,
          projetoSlug: projetoSlug || '-',
          status: statusItem,
          resumo,
        },
        ...curr,
      ].slice(0, 10),
    );
  }

  async function enviar(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const texto = comando.trim();
    if (!texto || enviando) return;
    setEnviando(true);
    try {
      const res = await enviarComandoMobileApi({
        modo,
        projetoSlug: projetoSlug || undefined,
        titulo: titulo.trim() || undefined,
        comando: texto,
        para: para.trim() || undefined,
        ...(modo === 'ordem' ? { complexidade } : {}),
        ...(modo === 'conversa' ? { incluirContextPack } : {}),
        ...(modo === 'tmux' ? { sessaoTmux: sessaoTmux.trim() || undefined, enviarEnter } : {}),
      });
      setComando('');
      if (modo === 'ordem' || modo === 'mural') {
        setTitulo('');
      }
      const statusHist = res.aviso ? 'aviso' : 'ok';
      const resumoHist = res.aviso ? `${res.resumo} (${res.aviso})` : res.resumo;
      registrarHistorico(statusHist, resumoHist);
      aoNotificar(res.aviso ? res.aviso : res.resumo);
      aoAtualizarEstado();
      if (modo === 'tmux') {
        const alvo = res.sessao || sessaoTmux.trim();
        setTimeout(() => capturarPreviewTmux(alvo), 240);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      registrarHistorico('erro', msg);
      aoNotificar(`Falha no envio: ${msg}`);
    } finally {
      setEnviando(false);
    }
  }

  async function enviarTeclaRapida(tecla: 'Enter' | 'C-c') {
    const alvo = sessaoTmux.trim();
    if (!alvo || !status?.tmuxDisponivel) return;
    try {
      await enviarParaTmuxApi(alvo, { teclaEspecial: tecla });
      setTimeout(() => capturarPreviewTmux(alvo), 200);
    } catch (err) {
      aoNotificar(`Erro ao enviar ${tecla}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Central de Comando Mobile"
      onClick={aoFechar}
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/70 backdrop-blur-[2px]"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="v-fade-slide w-full h-[92dvh] rounded-t-2xl sm:h-screen sm:w-[440px] sm:rounded-none sm:rounded-l-2xl border-t sm:border-t-0 sm:border-l border-v-accent-dim/80 bg-v-surface shadow-2xl flex flex-col overflow-hidden text-xs"
      >
        <div className="sm:hidden flex justify-center pt-2 pb-1 shrink-0">
          <span className="w-10 h-1 rounded-full bg-v-border" />
        </div>

        <div className="px-4 py-2.5 border-b border-v-subtle bg-v-card flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm text-v-accent">⚡</span>
            <h2 className="font-serif-vitral text-sm sm:text-base text-v-accent truncate">Comando</h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={carregarStatus}
              aria-label="Atualizar status"
              title="Atualizar status"
              className="vitral-focus px-2 py-1 rounded border border-v-border text-v-muted hover:text-v-ivory"
            >
              ↻
            </button>
            <button
              type="button"
              onClick={aoFechar}
              className="vitral-focus px-2.5 py-1 rounded border border-v-border text-v-muted hover:text-v-ivory"
            >
              Fechar
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto vitral-scroll px-4 py-3 space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="cmd-mobile-projeto" className="block text-[11px] text-v-muted">
              Projeto alvo
            </label>
            <select
              id="cmd-mobile-projeto"
              value={projetoSlug}
              onChange={e => setProjetoSlug(e.target.value)}
              className="vitral-focus w-full bg-v-card border border-v-border rounded-lg px-3 py-2 text-sm sm:text-xs text-v-ivory"
            >
              {modo === 'mural' && temSatelites && (
                <option value="todos">Todos os satélites (Core)</option>
              )}
              {projetosOrdenados.map(p => (
                <option key={p.slug} value={p.slug}>
                  {p.ehCore ? `◆ ${p.nome} (Core)` : p.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-vitral">
            <span
              className={`px-2 py-0.5 rounded-full border ${
                status?.tmuxDisponivel
                  ? 'border-v-ok/50 bg-v-ok/15 text-v-ok'
                  : 'border-v-border bg-v-card text-v-dim'
              }`}
            >
              tmux {status?.tmuxDisponivel ? 'on' : 'off'}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full border ${
                status?.antigravityCreateDisponivel
                  ? 'border-v-ok/50 bg-v-ok/15 text-v-ok'
                  : 'border-v-border bg-v-card text-v-dim'
              }`}
            >
              Conversa {status?.antigravityCreateDisponivel ? 'on' : 'mural'}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full border ${
                status?.claudeCliDisponivel
                  ? 'border-v-ok/50 bg-v-ok/15 text-v-ok'
                  : 'border-v-border bg-v-card text-v-dim'
              }`}
            >
              claude CLI {status?.claudeCliDisponivel ? 'on' : 'off'}
            </span>
          </div>

          {precisaTokenRemoto && (
            <div className="p-2.5 rounded-lg border border-v-crimson bg-v-blood/50 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-v-err">Acesso remoto requer token de dispositivo.</span>
              <button
                type="button"
                onClick={() => {
                  aoFechar();
                  aoAbrirAcessoRemoto();
                }}
                className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev text-v-accent shrink-0"
              >
                Autenticar
              </button>
            </div>
          )}

          <div
            role="tablist"
            aria-label="Modo de comando"
            className="grid grid-cols-4 gap-1 p-1 rounded-xl border border-v-border bg-v-card"
          >
            {MODOS_UI.map(item => {
              const ativo = modo === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={ativo}
                  onClick={() => setModo(item.id)}
                  className={`vitral-focus py-2 rounded-lg text-xs font-medium transition-colors ${
                    ativo
                      ? 'bg-v-elev border border-v-accent/70 text-v-accent shadow-[0_0_12px_rgba(var(--v-accent-rgb),var(--v-glow-alpha))]'
                      : 'border border-transparent text-v-muted hover:text-v-ivory'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {modo === 'ordem' && (
            <div className="grid grid-cols-1 gap-2">
              <input
                type="text"
                value={titulo}
                onChange={e => setTitulo(e.target.value)}
                placeholder="Título curto da ordem..."
                className="vitral-focus w-full bg-v-card border border-v-border rounded-lg px-3 py-2 text-sm sm:text-xs text-v-ivory"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Complexidade da ordem"
                  value={complexidade}
                  onChange={e => setComplexidade(e.target.value as 'baixa' | 'media' | 'alta')}
                  className="vitral-focus bg-v-card border border-v-border rounded-lg px-2.5 py-2 text-sm sm:text-xs text-v-ivory"
                >
                  <option value="baixa">Complexidade: baixa</option>
                  <option value="media">Complexidade: média</option>
                  <option value="alta">Complexidade: alta</option>
                </select>
                <input
                  type="text"
                  value={para}
                  onChange={e => setPara(e.target.value)}
                  placeholder="Time (ex.: time-a)"
                  className="vitral-focus bg-v-card border border-v-border rounded-lg px-2.5 py-2 text-sm sm:text-xs text-v-ivory"
                />
              </div>
            </div>
          )}

          {modo === 'conversa' && (
            <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-v-subtle bg-v-card cursor-pointer">
              <span className="text-v-ivory">Incluir Context Pack do projeto</span>
              <input
                type="checkbox"
                checked={incluirContextPack}
                onChange={e => setIncluirContextPack(e.target.checked)}
                className="accent-[var(--v-gold)] w-4 h-4"
              />
            </label>
          )}

          {modo === 'tmux' && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={sessaoTmux}
                  onChange={e => setSessaoTmux(e.target.value)}
                  aria-label="Nome da sessão tmux"
                  placeholder="orch-projeto"
                  className="vitral-focus flex-1 bg-v-card border border-v-border rounded-lg px-3 py-2 font-mono-vitral text-sm sm:text-xs text-v-ivory"
                />
                <label className="flex items-center gap-1.5 text-[11px] text-v-muted shrink-0">
                  <input
                    type="checkbox"
                    checked={enviarEnter}
                    onChange={e => setEnviarEnter(e.target.checked)}
                    className="accent-[var(--v-gold)]"
                  />
                  Enter
                </label>
              </div>
              <div className="rounded-lg border border-v-subtle bg-v-bg overflow-hidden">
                <div className="px-2.5 py-1.5 border-b border-v-subtle bg-v-card flex items-center justify-between gap-2">
                  <span className="font-mono-vitral text-[10px] text-v-muted truncate">
                    {sessaoTmux || 'sessão tmux'} · live 1.5s
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={!status?.tmuxDisponivel}
                      onClick={() => enviarTeclaRapida('Enter')}
                      className="vitral-focus px-2 py-0.5 rounded border border-v-border bg-v-surface font-mono-vitral text-[10px] text-v-ivory disabled:opacity-40"
                    >
                      Enter
                    </button>
                    <button
                      type="button"
                      disabled={!status?.tmuxDisponivel}
                      onClick={() => enviarTeclaRapida('C-c')}
                      className="vitral-focus px-2 py-0.5 rounded border border-v-crimson/70 bg-v-blood/50 font-mono-vitral text-[10px] text-v-err disabled:opacity-40"
                    >
                      Ctrl+C
                    </button>
                  </div>
                </div>
                <pre className="h-36 overflow-auto vitral-scroll p-2.5 font-mono-vitral text-[11px] leading-relaxed text-v-ivory whitespace-pre-wrap select-text">
                  {status?.tmuxDisponivel
                    ? previewTmux || 'Aguardando saída da sessão...'
                    : 'tmux não encontrado neste host.'}
                </pre>
              </div>
            </div>
          )}

          {historico.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] text-v-dim font-mono-vitral uppercase tracking-wider">
                Enviados nesta sessão
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto vitral-scroll">
                {historico.map(item => (
                  <div
                    key={item.id}
                    className={`p-2 rounded-lg border text-[11px] ${
                      item.status === 'erro'
                        ? 'border-v-crimson/70 bg-v-blood/40 text-v-err'
                        : item.status === 'aviso'
                          ? 'border-v-accent-dim/70 bg-v-card text-v-accent'
                          : 'border-v-ok/40 bg-v-ok/10 text-v-ivory'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono-vitral text-[10px] text-v-dim">
                      <span>
                        {item.modo.toUpperCase()} · {item.projetoSlug}
                      </span>
                      <span>{item.hora}</span>
                    </div>
                    <div className="mt-0.5 break-words">{item.resumo}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={enviar}
          className="px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] border-t border-v-subtle bg-v-card space-y-2.5 shrink-0"
        >
          <textarea
            value={comando}
            onChange={e => setComando(e.target.value)}
            rows={3}
            enterKeyHint="send"
            placeholder={
              modo === 'mural'
                ? 'Escreva ou dite uma diretriz para o mural...'
                : modo === 'ordem'
                  ? 'Descreva o escopo da ordem (ORD)...'
                  : modo === 'tmux'
                    ? 'Comando para a sessão tmux...'
                    : 'Instrução para iniciar uma nova conversa...'
            }
            className="vitral-focus w-full resize-none bg-v-bg border border-v-border rounded-xl px-3 py-2.5 text-base sm:text-xs text-v-ivory"
          />
          <button
            type="submit"
            disabled={!comando.trim() || enviando || (modo === 'tmux' && !status?.tmuxDisponivel)}
            className="vitral-focus w-full py-3 sm:py-2.5 rounded-xl border border-v-accent bg-v-accent/20 hover:bg-v-accent/30 text-v-accent font-medium text-sm sm:text-xs shadow-[0_0_18px_rgba(var(--v-accent-rgb),var(--v-glow-alpha))] disabled:opacity-45 transition-colors"
          >
            {enviando ? 'Enviando...' : '⚡ Enviar Comando'}
          </button>
        </form>
      </div>
    </div>
  );
}
