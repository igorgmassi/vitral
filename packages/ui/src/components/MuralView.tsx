import { useState, type FormEvent } from 'react';
import { confirmarSyncApi, enviarMuralApi, publicarRegraApi } from '../api';
import type { EntradaChangelog, MensagemMural, NoEquipe } from '../types';

const TIPO_STYLE: Record<string, string> = {
  ORDEM: 'text-[#7be08a] border-[#7be08a]/50 bg-[#7be08a]/10',
  APROVACAO: 'text-[#f08a96] border-[#961b26] bg-[#470b12]/70',
  REGRA: 'text-[#e2ba5d] border-[#8a642c] bg-[#e2ba5d]/10',
  COORDENACAO: 'text-[#7d9cc8] border-[#7d9cc8]/50 bg-[#7d9cc8]/10',
  HANDOFF: 'text-[#bfb3a4] border-[#463a35] bg-[#29211f]',
};

interface Props {
  slugProjeto: string;
  versaoVigente: string;
  nos: NoEquipe[];
  mural: MensagemMural[];
  changelog: EntradaChangelog[];
  aoNotificar: (msg: string) => void;
  aoAtualizar: () => void;
}

export function MuralView({ slugProjeto, versaoVigente, nos, mural, changelog, aoNotificar, aoAtualizar }: Props) {
  const [filtro, setFiltro] = useState<string>('TODOS');
  const [busca, setBusca] = useState<string>('');
  const [modoComposer, setModoComposer] = useState<'mensagem' | 'regra'>('mensagem');
  const [texto, setTexto] = useState<string>('');
  const [enviando, setEnvio] = useState<boolean>(false);
  const [sincronizandoId, setSincronizandoId] = useState<string | null>(null);
  const [ultimoSync, setUltimoSync] = useState<{ versao: string; nomes: string[]; hora: string } | null>(null);

  const filtradas = mural.filter(m => {
    if (filtro !== 'TODOS' && m.tipo !== filtro) return false;
    if (busca.trim()) {
      const q = busca.toLowerCase();
      return m.assunto.toLowerCase().includes(q) || m.de.toLowerCase().includes(q) || m.para.toLowerCase().includes(q);
    }
    return true;
  });

  const desyncCount = nos.filter(n => n.syncRegras !== versaoVigente).length;

  function formatarHoraCurta(iso: string): string {
    if (!iso) return '';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso.slice(11, 16);
    return dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  async function aoEnviar(e: FormEvent) {
    e.preventDefault();
    const limpo = texto.trim();
    if (!limpo || enviando) return;
    setEnvio(true);
    try {
      if (modoComposer === 'regra') {
        const res = await publicarRegraApi(slugProjeto, limpo);
        aoNotificar(`Regra ${res.versao} publicada`);
      } else {
        await enviarMuralApi(slugProjeto, limpo);
        aoNotificar('Mensagem publicada no mural');
      }
      setTexto('');
      await Promise.resolve(aoAtualizar());
    } catch (err) {
      aoNotificar(`Erro: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setEnvio(false);
    }
  }

  async function sincronizar(noId: string) {
    if (sincronizandoId) return;
    setSincronizandoId(noId);
    try {
      const res = await confirmarSyncApi(slugProjeto, noId);
      const nomes = res.atualizados?.map(a => `${a.nome} (${a.de} → ${a.para})`) ?? [noId];
      const hora = formatarHoraCurta(res.atualizadoEm ?? new Date().toISOString());
      setUltimoSync({ versao: res.versao, nomes, hora });
      aoNotificar(`Sincronizado em ${res.versao}: ${nomes.join(', ')}`);
      await Promise.resolve(aoAtualizar());
    } catch (err) {
      aoNotificar(`Erro no sync: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSincronizandoId(null);
    }
  }

  return (
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      <div className="xl:col-span-7 bg-[#110d0e] border border-white/[0.08] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
          <div>
            <h2 className="font-serif-vitral text-sm text-[#e2ba5d] tracking-wider">Mural Inter-Times</h2>
            <p className="text-xs text-[#9e9183]">Coordenação persistida e publicação de regras versionadas.</p>
          </div>
          <input
            type="search"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar no mural..."
            className="vitral-focus bg-[#1c1616] border border-[#463a35] rounded px-2.5 py-1 text-xs text-[#f2e7ce] w-full sm:w-52"
          />
        </div>

        <form onSubmit={aoEnviar} className="bg-[#1c1616] border border-[#8a642c]/60 rounded-md p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setModoComposer('mensagem')}
              className={`vitral-focus px-2.5 py-1 rounded border ${
                modoComposer === 'mensagem' ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]' : 'border-[#463a35] text-[#bfb3a4]'
              }`}
            >
              Mensagem ao Mural
            </button>
            <button
              type="button"
              onClick={() => setModoComposer('regra')}
              className={`vitral-focus px-2.5 py-1 rounded border ${
                modoComposer === 'regra' ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]' : 'border-[#463a35] text-[#bfb3a4]'
              }`}
            >
              Publicar Nova Regra
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={texto}
              onChange={e => setTexto(e.target.value)}
              placeholder={
                modoComposer === 'regra'
                  ? 'Descreva a nova regra (incrementa versão vigente)...'
                  : 'Enviar aviso para todos os times...'
              }
              className="vitral-focus flex-1 bg-[#080607] border border-[#463a35] rounded px-3 py-1.5 text-xs text-[#f2e7ce]"
            />
            <button
              type="submit"
              disabled={enviando}
              className="vitral-focus px-3.5 py-1.5 rounded border border-[#8a642c] bg-[#961b26] hover:bg-[#b12330] disabled:opacity-50 text-xs font-medium text-[#f2e7ce] whitespace-nowrap"
            >
              {enviando ? 'Enviando...' : modoComposer === 'regra' ? 'Publicar regra' : 'Publicar no mural'}
            </button>
          </div>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {['TODOS', 'ORDEM', 'APROVACAO', 'REGRA', 'COORDENACAO', 'HANDOFF'].map(tp => (
            <button
              key={tp}
              type="button"
              onClick={() => setFiltro(tp)}
              className={`vitral-focus px-2.5 py-1 rounded text-xs border ${
                filtro === tp ? 'border-[#8a642c] bg-[#29211f] text-[#e2ba5d]' : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4]'
              }`}
            >
              {tp}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {filtradas.map(m => (
            <div key={m.id} className="bg-[#1c1616] border border-white/[0.08] rounded-md p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono-vitral text-[#9e9183]">{m.id}</span>
                  <span className={`px-2 py-0.5 rounded border text-xs ${TIPO_STYLE[m.tipo] ?? TIPO_STYLE.HANDOFF}`}>
                    {m.tipo}
                  </span>
                  <span className="font-mono-vitral text-[#f2e7ce]">
                    {m.de} → {m.para}
                  </span>
                </div>
                <span className="font-mono-vitral text-[#9e9183]">{m.hora}</span>
              </div>
              <p className="text-xs text-[#f2e7ce] mt-1.5">{m.assunto}</p>
            </div>
          ))}
          {filtradas.length === 0 && (
            <div className="text-xs text-[#9e9183] py-6 text-center">Nenhuma mensagem encontrada.</div>
          )}
        </div>
      </div>

      <div className="xl:col-span-5 space-y-4">
        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-serif-vitral text-sm text-[#e2ba5d] tracking-wider">Matriz de Sincronia</h3>
              <span className="font-mono-vitral text-xs text-[#9e9183]">Vigente: {versaoVigente}</span>
            </div>
            {desyncCount > 0 && (
              <button
                type="button"
                disabled={sincronizandoId !== null}
                onClick={() => sincronizar('todos')}
                className="vitral-focus px-2.5 py-1 rounded border border-[#8a642c] bg-[#29211f] disabled:opacity-50 text-xs text-[#e2ba5d]"
              >
                {sincronizandoId === 'todos' ? 'Sincronizando...' : `Sincronizar todos (${desyncCount})`}
              </button>
            )}
          </div>

          {ultimoSync && (
            <div className="bg-[#7be08a]/10 border border-[#7be08a]/40 rounded px-3 py-2 text-xs text-[#f2e7ce] flex items-start justify-between gap-2">
              <div>
                <span className="font-mono-vitral text-[#7be08a] font-semibold">
                  Sync confirmado em {ultimoSync.versao} ({ultimoSync.hora})
                </span>
                <div className="text-[#bfb3a4] mt-0.5">{ultimoSync.nomes.join(' · ')}</div>
              </div>
              <button
                type="button"
                onClick={() => setUltimoSync(null)}
                className="vitral-focus text-[#9e9183] hover:text-[#f2e7ce] shrink-0"
                aria-label="Dispensar confirmação"
              >
                ×
              </button>
            </div>
          )}

          <div className="space-y-2">
            {nos.map(n => {
              const ok = n.syncRegras === versaoVigente;
              const emSync = sincronizandoId === n.id || sincronizandoId === 'todos';
              return (
                <div
                  key={n.id}
                  className={`flex items-center justify-between gap-2 bg-[#110d0e] border ${
                    ok ? 'border-white/[0.08]' : 'border-[#961b26]'
                  } rounded px-3 py-2 text-xs`}
                >
                  <div className="min-w-0">
                    <span className="text-[#f2e7ce] font-medium">{n.nome}</span>
                    <span className="font-mono-vitral text-[#9e9183] ml-2">{n.syncRegras}</span>
                    {n.ultimaAtividade && (
                      <span className="font-mono-vitral text-[#7d7166] ml-2">
                        {formatarHoraCurta(n.ultimaAtividade)}
                      </span>
                    )}
                  </div>
                  {ok ? (
                    <span className="font-mono-vitral text-[#7be08a] shrink-0">Sincronizado</span>
                  ) : (
                    <button
                      type="button"
                      disabled={sincronizandoId !== null}
                      onClick={() => sincronizar(n.id)}
                      className="vitral-focus px-2.5 py-1 rounded border border-[#8a642c] bg-[#29211f] disabled:opacity-50 text-xs text-[#e2ba5d] shrink-0"
                    >
                      {emSync ? 'Sincronizando...' : `Confirmar ${versaoVigente}`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-[#1c1616] border border-white/[0.08] rounded-lg p-4 space-y-3">
          <h3 className="font-serif-vitral text-sm text-[#e2ba5d] tracking-wider">Changelog de Regras</h3>
          <ul className="space-y-2.5">
            {changelog.map(r => (
              <li key={r.versao} className="bg-[#110d0e] border border-white/[0.08] rounded p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono-vitral text-[#e2ba5d] font-semibold">{r.versao}</span>
                  <span className="text-[#9e9183]">
                    {r.data} · {r.autor}
                  </span>
                </div>
                <p className="text-[#f2e7ce]">{r.resumo}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
