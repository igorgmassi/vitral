import { useEffect, useState, type FormEvent } from 'react';
import { propagarDoCoreApi } from '../api';
import type { ProjetoTorreVivo } from '../types';

interface Props {
  aberto: boolean;
  projetoCore: ProjetoTorreVivo;
  satelites: ProjetoTorreVivo[];
  aoFechar: () => void;
  aoSucesso: (msg: string) => void;
}

export function DespachoCoreModal({ aberto, projetoCore, satelites, aoFechar, aoSucesso }: Props) {
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [modo, setModo] = useState<'regra' | 'diretriz'>('regra');
  const [assunto, setAssunto] = useState('');
  const [corpo, setCorpo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!aberto) return;
    setSelecionados(satelites.map(s => s.slug));
    setModo('regra');
    setAssunto('');
    setCorpo('');
    setErro('');
  }, [aberto, satelites]);

  if (!aberto) return null;

  function alternarDestino(slug: string) {
    setSelecionados(prev => (prev.includes(slug) ? prev.filter(x => x !== slug) : [...prev, slug]));
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!assunto.trim()) {
      setErro('Informe o assunto da regra ou diretriz.');
      return;
    }
    if (selecionados.length === 0) {
      setErro('Selecione pelo menos um projeto satélite.');
      return;
    }
    setEnviando(true);
    setErro('');
    try {
      const res = await propagarDoCoreApi({
        projetoCore: projetoCore.slug,
        destinos: selecionados,
        assunto: assunto.trim(),
        corpo: corpo.trim() || undefined,
        tipo: modo === 'regra' ? 'REGRA' : 'COORDENACAO',
        publicarRegra: modo === 'regra',
      });
      aoSucesso(
        `Core ${projetoCore.nome} despachou para ${res.totalDestinos} projeto(s)${res.publicarRegra ? ' com publicação de regra' : ''}.`,
      );
      aoFechar();
    } catch (err) {
      setErro(err instanceof Error ? err.message : String(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Despacho Central — ${projetoCore.nome}`}
    >
      <form
        onSubmit={enviar}
        className="w-full max-w-xl rounded-2xl border border-v-accent bg-v-surface shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-v-subtle bg-v-card/85 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-v-accent text-sm">◆</span>
            <h2 className="font-serif-vitral text-sm tracking-wider text-v-accent truncate">
              Despacho Central — {projetoCore.nome}
            </h2>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="vitral-focus px-2.5 py-1 rounded border border-v-subtle text-xs text-v-muted hover:text-v-ivory"
          >
            Fechar
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-lg border border-v-accent-dim/60 bg-v-elev/60 px-3.5 py-2.5 text-xs text-v-ivory/90 leading-relaxed">
            Isolamento entre projetos ativo: projetos satélites nunca se comunicam entre si. Toda regra ou diretriz passa exclusivamente pelo Core.
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] uppercase tracking-wider text-v-dim font-mono-vitral">
                Projetos Satélites ({selecionados.length}/{satelites.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelecionados(satelites.map(s => s.slug))}
                  className="text-[11px] text-v-accent hover:underline"
                >
                  Todos
                </button>
                <span className="text-v-dim text-[11px]">·</span>
                <button
                  type="button"
                  onClick={() => setSelecionados([])}
                  className="text-[11px] text-v-muted hover:text-v-ivory hover:underline"
                >
                  Limpar
                </button>
              </div>
            </div>

            {satelites.length === 0 ? (
              <div className="rounded-lg border border-v-subtle bg-v-card/50 px-3 py-2.5 text-xs text-v-dim">
                Nenhum projeto satélite anexado no momento.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                {satelites.map(sat => {
                  const marcado = selecionados.includes(sat.slug);
                  return (
                    <label
                      key={sat.slug}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer text-xs transition-colors ${
                        marcado
                          ? 'border-v-accent/70 bg-v-elev text-v-ivory'
                          : 'border-v-subtle bg-v-card/60 text-v-muted hover:border-v-border'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() => alternarDestino(sat.slug)}
                          className="accent-[#e2ba5d]"
                        />
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            sat.runningCount > 0 ? 'bg-v-ok' : 'bg-v-dim'
                          }`}
                        />
                        <span className="truncate font-medium">{sat.nome}</span>
                      </span>
                      <span className="font-mono-vitral text-[10px] text-v-accent shrink-0">
                        {sat.ultimaVersaoRegras}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <span className="block text-[11px] uppercase tracking-wider text-v-dim font-mono-vitral mb-2">
              Modo de Despacho
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setModo('regra')}
                className={`vitral-focus px-3 py-2 rounded-lg border text-xs text-left transition-colors ${
                  modo === 'regra'
                    ? 'border-v-accent bg-v-elev text-v-accent font-medium'
                    : 'border-v-subtle bg-v-card/60 text-v-muted hover:text-v-ivory'
                }`}
              >
                Publicar Regra Global (vN)
              </button>
              <button
                type="button"
                onClick={() => setModo('diretriz')}
                className={`vitral-focus px-3 py-2 rounded-lg border text-xs text-left transition-colors ${
                  modo === 'diretriz'
                    ? 'border-v-accent bg-v-elev text-v-accent font-medium'
                    : 'border-v-subtle bg-v-card/60 text-v-muted hover:text-v-ivory'
                }`}
              >
                Diretriz no Mural
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-v-dim font-mono-vitral mb-1.5">
              Assunto / Regra
            </label>
            <input
              type="text"
              value={assunto}
              onChange={e => setAssunto(e.target.value)}
              placeholder={
                modo === 'regra'
                  ? 'Ex.: Exigir revisão independente antes de qualquer merge'
                  : 'Ex.: Priorizar validação visual antes do fechamento da etapa'
              }
              className="w-full rounded-lg border border-v-subtle bg-v-bg px-3 py-2 text-xs text-v-ivory placeholder:text-v-dim focus:outline-none focus:border-v-accent"
            />
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-v-dim font-mono-vitral mb-1.5">
              Detalhes (opcional)
            </label>
            <textarea
              rows={3}
              value={corpo}
              onChange={e => setCorpo(e.target.value)}
              placeholder="Contexto técnico, escopo ou observações para os orquestradores de destino..."
              className="w-full rounded-lg border border-v-subtle bg-v-bg px-3 py-2 text-xs text-v-ivory placeholder:text-v-dim focus:outline-none focus:border-v-accent resize-none"
            />
          </div>

          {erro && (
            <div className="rounded-lg border border-v-err/70 bg-v-err/10 px-3 py-2 text-xs text-v-err">
              {erro}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-v-subtle bg-v-card/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={aoFechar}
            className="vitral-focus px-3 py-1.5 rounded-lg border border-v-subtle text-xs text-v-muted hover:text-v-ivory"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={enviando || satelites.length === 0}
            className="vitral-focus px-4 py-1.5 rounded-lg border border-v-accent bg-v-accent/20 text-xs text-v-accent font-medium hover:bg-v-accent/30 disabled:opacity-50"
          >
            {enviando ? 'Despachando...' : 'Despachar via Core'}
          </button>
        </div>
      </form>
    </div>
  );
}
