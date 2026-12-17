import { useCallback, useEffect, useState } from 'react';
import {
  capturarPainelTmuxApi,
  criarSessaoTmuxApi,
  encerrarSessaoTmuxApi,
  enviarParaTmuxApi,
  listarSessoesTmuxApi,
} from '../api';
import type { SessaoTmuxInfo } from '../types';

interface Props {
  aberto: boolean;
  slugProjeto: string;
  cwdPadrao?: string;
  aoFechar: () => void;
  aoNotificar: (msg: string) => void;
}

export function TerminalTmuxModal({ aberto, slugProjeto, cwdPadrao, aoFechar, aoNotificar }: Props) {
  const [disponivel, setDisponivel] = useState(true);
  const [versaoTmux, setVersaoTmux] = useState('');
  const [sessoes, setSessoes] = useState<SessaoTmuxInfo[]>([]);
  const [sessaoAtiva, setSessaoAtiva] = useState<string>('');
  const [conteudo, setConteudo] = useState<string>('');
  const [comando, setComando] = useState('');
  const [novaSessaoNome, setNovaSessaoNome] = useState(() => `vitral-${slugProjeto || 'cmd'}`);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [carregando, setCarregando] = useState(false);

  const atualizarSessoes = useCallback(async () => {
    try {
      const res = await listarSessoesTmuxApi();
      setDisponivel(res.disponivel);
      setVersaoTmux(res.versao);
      setSessoes(res.sessoes);
      setSessaoAtiva(curr => {
        if (curr && res.sessoes.some(s => s.nome === curr)) return curr;
        return res.sessoes[0]?.nome ?? '';
      });
    } catch (e) {
      aoNotificar(`Erro ao listar tmux: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [aoNotificar]);

  const capturarSaida = useCallback(async (sessao: string) => {
    if (!sessao) {
      setConteudo('');
      return;
    }
    try {
      const cap = await capturarPainelTmuxApi(sessao, 160);
      setConteudo(cap.conteudo);
    } catch (e) {
      setConteudo(`Erro ao capturar painel de ${sessao}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, []);

  useEffect(() => {
    if (!aberto) return;
    setNovaSessaoNome(`vitral-${slugProjeto || 'cmd'}`);
    atualizarSessoes();
  }, [aberto, slugProjeto, atualizarSessoes]);

  useEffect(() => {
    if (!aberto || !sessaoAtiva) return;
    capturarSaida(sessaoAtiva);
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      capturarSaida(sessaoAtiva);
    }, 1200);
    return () => clearInterval(timer);
  }, [aberto, sessaoAtiva, autoRefresh, capturarSaida]);

  if (!aberto) return null;

  async function criarNovaSessao() {
    const nome = novaSessaoNome.trim();
    if (!nome) return;
    setCarregando(true);
    try {
      const criada = await criarSessaoTmuxApi(nome, cwdPadrao);
      await atualizarSessoes();
      setSessaoAtiva(criada.nome);
      aoNotificar(`Sessão tmux "${criada.nome}" criada`);
    } catch (e) {
      aoNotificar(`Falha ao criar sessão: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setCarregando(false);
    }
  }

  async function enviarComando(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!sessaoAtiva || !comando.trim()) return;
    const texto = comando;
    setComando('');
    try {
      await enviarParaTmuxApi(sessaoAtiva, { texto, enviarEnter: true });
      setTimeout(() => capturarSaida(sessaoAtiva), 220);
    } catch (err) {
      aoNotificar(`Erro ao enviar comando: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function enviarTecla(tecla: 'C-c' | 'C-l' | 'Up' | 'Down' | 'Enter') {
    if (!sessaoAtiva) return;
    try {
      await enviarParaTmuxApi(sessaoAtiva, { teclaEspecial: tecla });
      setTimeout(() => capturarSaida(sessaoAtiva), 180);
    } catch (err) {
      aoNotificar(`Erro ao enviar tecla: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function encerrarAtiva() {
    if (!sessaoAtiva) return;
    try {
      await encerrarSessaoTmuxApi(sessaoAtiva);
      aoNotificar(`Sessão "${sessaoAtiva}" encerrada`);
      setSessaoAtiva('');
      setConteudo('');
      await atualizarSessoes();
    } catch (err) {
      aoNotificar(`Erro ao encerrar sessão: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Terminal tmux Remoto"
      onClick={aoFechar}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-[2px] p-3 sm:p-6"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="v-fade-slide w-full max-w-5xl h-[82vh] rounded-xl border border-v-accent-dim bg-v-surface shadow-2xl overflow-hidden flex flex-col text-xs"
      >
        <div className="px-5 py-3 border-b border-v-subtle bg-v-card flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className={`w-2 h-2 rounded-full ${disponivel ? 'bg-v-ok' : 'bg-v-err'}`} />
            <h2 className="font-serif-vitral text-base text-v-accent">Terminal tmux Embarcado</h2>
            <span className="font-mono-vitral text-[11px] px-2 py-0.5 rounded bg-v-bg border border-v-border text-v-muted">
              {disponivel ? versaoTmux || 'tmux ativo' : 'tmux não encontrado'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAutoRefresh(v => !v)}
              className={`vitral-focus px-2.5 py-1 rounded border font-mono-vitral text-[11px] ${
                autoRefresh ? 'border-v-ok/60 bg-v-ok/15 text-v-ok' : 'border-v-border text-v-dim'
              }`}
            >
              {autoRefresh ? 'Auto 1.2s' : 'Pausado'}
            </button>
            <button
              type="button"
              onClick={atualizarSessoes}
              className="vitral-focus px-2.5 py-1 rounded border border-v-border text-v-muted hover:text-v-ivory"
            >
              ↻ Sessões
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

        <div className="px-4 py-2.5 border-b border-v-subtle bg-v-bg/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {sessoes.length === 0 ? (
              <span className="text-v-dim">Nenhuma sessão tmux rodando agora.</span>
            ) : (
              sessoes.map(s => (
                <button
                  key={s.nome}
                  type="button"
                  onClick={() => setSessaoAtiva(s.nome)}
                  className={`vitral-focus px-2.5 py-1 rounded border font-mono-vitral text-[11px] ${
                    sessaoAtiva === s.nome
                      ? 'border-v-accent-dim bg-v-elev text-v-accent font-medium'
                      : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
                  }`}
                >
                  {s.nome} ({s.janelas}w)
                </button>
              ))
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={novaSessaoNome}
              onChange={e => setNovaSessaoNome(e.target.value)}
              placeholder="nome-sessao"
              className="vitral-focus w-36 bg-v-card border border-v-border rounded px-2 py-1 font-mono-vitral text-v-ivory"
            />
            <button
              type="button"
              disabled={!disponivel || carregando || !novaSessaoNome.trim()}
              onClick={criarNovaSessao}
              className="vitral-focus px-2.5 py-1 rounded border border-v-accent-dim bg-v-elev text-v-accent disabled:opacity-50"
            >
              + Nova Sessão
            </button>
            {sessaoAtiva && (
              <button
                type="button"
                onClick={encerrarAtiva}
                className="vitral-focus px-2.5 py-1 rounded border border-v-crimson bg-v-blood/60 text-v-err"
              >
                Encerrar
              </button>
            )}
          </div>
        </div>

        <pre className="flex-1 min-h-0 overflow-auto vitral-scroll p-4 bg-v-bg font-mono-vitral text-[12px] leading-relaxed text-v-ivory whitespace-pre-wrap select-text">
          {sessaoAtiva
            ? conteudo || 'Sessão ativa aguardando saída...'
            : 'Selecione uma sessão tmux acima ou crie uma nova para operar o host diretamente pelo Vitral.'}
        </pre>

        <div className="px-4 py-2.5 border-t border-v-subtle bg-v-card flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!sessaoAtiva}
              onClick={() => enviarTecla('C-c')}
              className="vitral-focus px-2 py-1 rounded border border-v-border bg-v-surface font-mono-vitral text-[11px] text-v-err disabled:opacity-40"
            >
              Ctrl+C
            </button>
            <button
              type="button"
              disabled={!sessaoAtiva}
              onClick={() => enviarTecla('C-l')}
              className="vitral-focus px-2 py-1 rounded border border-v-border bg-v-surface font-mono-vitral text-[11px] text-v-muted disabled:opacity-40"
            >
              Ctrl+L
            </button>
            <button
              type="button"
              disabled={!sessaoAtiva}
              onClick={() => enviarTecla('Up')}
              className="vitral-focus px-2 py-1 rounded border border-v-border bg-v-surface font-mono-vitral text-[11px] text-v-muted disabled:opacity-40"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={!sessaoAtiva}
              onClick={() => capturarSaida(sessaoAtiva)}
              className="vitral-focus px-2 py-1 rounded border border-v-border bg-v-surface font-mono-vitral text-[11px] text-v-muted disabled:opacity-40"
            >
              ↻
            </button>
          </div>
          <form onSubmit={enviarComando} className="flex-1 flex items-center gap-2 min-w-[240px]">
            <input
              type="text"
              disabled={!sessaoAtiva}
              value={comando}
              onChange={e => setComando(e.target.value)}
              placeholder={sessaoAtiva ? `Comando para ${sessaoAtiva}...` : 'Selecione ou crie uma sessão tmux'}
              className="vitral-focus flex-1 bg-v-bg border border-v-border rounded px-3 py-1.5 font-mono-vitral text-v-ivory disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!sessaoAtiva || !comando.trim()}
              className="vitral-focus px-3 py-1.5 rounded border border-v-accent-dim bg-v-elev text-v-accent font-medium disabled:opacity-50"
            >
              Enviar
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
