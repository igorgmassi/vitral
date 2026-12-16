import { useEffect, useMemo, useState } from 'react';
import {
  FAMILIAS_MODELO,
  NIVEIS_ESFORCO,
  PERFIS_ESFORCO_PADRAO,
  calibrarEsforcoLoteApi,
  montarNomeModelo,
  parsearModeloEsforco,
  type FamiliaModeloInfo,
  type NivelEsforcoInfo,
  type PerfilEsforcoPadrao,
} from '../api';
import type { EstadoProjetoCompleto, NoEquipe, PerfilEsforcoCustom, SwarmEnxame } from '../types';

interface Props {
  aberto: boolean;
  estado: EstadoProjetoCompleto;
  swarms: SwarmEnxame[];
  aoFechar: () => void;
  aoNotificar: (msg: string) => void;
  aoAtualizar: () => void;
}

const PAPEIS_SWARM_BASE = ['planejador', 'desenvolvedor', 'revisor', 'devops', 'tech-lead'];

function resolverModeloPerfilParaNo(no: NoEquipe, perfil: PerfilEsforcoPadrao): string {
  if (no.tipo === 'orquestrador') return perfil.orquestrador;
  if (no.tipo === 'time') return perfil.time;
  if (no.id === 'guia-sistema' || no.id === 'operacoes-ops') return perfil.nucleoRapido;
  return perfil.nucleoAnalitico;
}

function resolverModeloPerfilParaWorker(workerId: string, perfil: PerfilEsforcoPadrao): string {
  if (perfil.workers[workerId]) return perfil.workers[workerId];
  const lower = workerId.toLowerCase();
  if (lower.includes('plan')) return perfil.workers.planejador ?? perfil.orquestrador;
  if (lower.includes('rev')) return perfil.workers.revisor ?? perfil.workers.review ?? perfil.nucleoAnalitico;
  if (lower.includes('devops')) return perfil.workers.devops ?? perfil.nucleoRapido;
  if (lower.includes('banco') || lower.includes('db')) {
    return perfil.workers['especialista-banco'] ?? perfil.nucleoAnalitico;
  }
  if (lower.includes('tech')) return perfil.workers['tech-lead'] ?? perfil.orquestrador;
  if (lower.includes('dev')) return perfil.workers.desenvolvedor ?? perfil.time;
  return perfil.time;
}

function slugModeloSwarm(modeloCurto: string): string {
  const { familia, esforco } = parsearModeloEsforco(modeloCurto);
  return `gemini-4-${familia.toLowerCase()}-${esforco.toLowerCase()}`;
}

export function PerfisEsforcoModal({
  aberto,
  estado,
  swarms,
  aoFechar,
  aoNotificar,
  aoAtualizar,
}: Props) {
  const nos = estado.registro.nos.filter(n => n.tipo !== 'temporario' && !n.temporario);
  const prefs = estado.preferencias;

  const workersDetectados = useMemo(() => {
    const ids = new Set<string>();
    const slugProjeto = estado.manifesto.projeto.slug;
    const swarmsVinculados = swarms.filter(s =>
      nos.some(
        n =>
          (n.swarmId && s.id === n.swarmId) ||
          (n.conversationId && s.id === n.conversationId) ||
          (!n.conversationId && s.projetoSlug === slugProjeto && s.timeIdVinculado === n.id),
      ),
    );
    for (const sw of swarmsVinculados) {
      for (const w of sw.workers) {
        if (w.estado !== 'killed') ids.add(w.id);
      }
    }
    for (const k of Object.keys(prefs?.esforcoWorkers ?? {})) {
      ids.add(k);
    }
    if (ids.size === 0) {
      for (const p of PAPEIS_SWARM_BASE) ids.add(p);
    }
    return Array.from(ids);
  }, [swarms, nos, prefs?.esforcoWorkers]);

  const [perfilAtivo, setPerfilAtivo] = useState<string>(prefs?.perfilEsforcoAtivo ?? 'custom');
  const [mapaNos, setMapaNos] = useState<Record<string, string>>({});
  const [mapaWorkers, setMapaWorkers] = useState<Record<string, string>>({});
  const [publicarMural, setPublicarMural] = useState<boolean>(true);
  const [nomeNovoPerfil, setNomeNovoPerfil] = useState<string>('');
  const [perfisCustom, setPerfisCustom] = useState<PerfilEsforcoCustom[]>(prefs?.perfisCustom ?? []);
  const [salvando, setSalvando] = useState<boolean>(false);

  useEffect(() => {
    if (!aberto) return;
    const initNos: Record<string, string> = {};
    for (const n of nos) {
      initNos[n.id] = parsearModeloEsforco(n.modelo).curto;
    }
    const initWorkers: Record<string, string> = {};
    for (const wid of workersDetectados) {
      const salvo = prefs?.esforcoWorkers?.[wid];
      initWorkers[wid] = salvo ? parsearModeloEsforco(salvo).curto : 'Carbon High';
    }
    setMapaNos(initNos);
    setMapaWorkers(initWorkers);
    setPerfilAtivo(prefs?.perfilEsforcoAtivo ?? 'custom');
    setPerfisCustom(prefs?.perfisCustom ?? []);
  }, [aberto, nos, workersDetectados, prefs]);

  if (!aberto) return null;

  function aplicarPerfilPadrao(perfil: PerfilEsforcoPadrao) {
    setPerfilAtivo(perfil.id);
    const proxNos: Record<string, string> = {};
    for (const n of nos) {
      proxNos[n.id] = resolverModeloPerfilParaNo(n, perfil);
    }
    const proxWorkers: Record<string, string> = {};
    for (const wid of workersDetectados) {
      proxWorkers[wid] = resolverModeloPerfilParaWorker(wid, perfil);
    }
    setMapaNos(proxNos);
    setMapaWorkers(proxWorkers);
  }

  function aplicarPerfilCustom(perfil: PerfilEsforcoCustom) {
    setPerfilAtivo(perfil.id);
    setMapaNos(curr => ({ ...curr, ...perfil.porNo }));
    if (perfil.porWorker) {
      setMapaWorkers(curr => ({ ...curr, ...perfil.porWorker }));
    }
  }

  function alterarNo(noId: string, familia: FamiliaModeloInfo['id'], esforco: NivelEsforcoInfo['label']) {
    setPerfilAtivo('custom');
    setMapaNos(curr => ({ ...curr, [noId]: montarNomeModelo(familia, esforco) }));
  }

  function alterarWorker(wid: string, familia: FamiliaModeloInfo['id'], esforco: NivelEsforcoInfo['label']) {
    setPerfilAtivo('custom');
    setMapaWorkers(curr => ({ ...curr, [wid]: montarNomeModelo(familia, esforco) }));
  }

  function salvarComoPerfilCustom() {
    const limpo = nomeNovoPerfil.trim();
    if (!limpo) return;
    const novo: PerfilEsforcoCustom = {
      id: `custom-${limpo.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
      nome: limpo,
      descricao: `Salvo com ${nos.length} agente(s) e ${workersDetectados.length} papel(is) Swarm`,
      porNo: { ...mapaNos },
      porWorker: { ...mapaWorkers },
    };
    setPerfisCustom(curr => [...curr, novo]);
    setPerfilAtivo(novo.id);
    setNomeNovoPerfil('');
    aoNotificar(`Perfil "${limpo}" adicionado (clique em Aplicar Esforços para persistir)`);
  }

  function removerPerfilCustom(id: string) {
    setPerfisCustom(curr => curr.filter(p => p.id !== id));
    if (perfilAtivo === id) setPerfilAtivo('custom');
  }

  async function copiarComandosSwarm() {
    const linhas = Object.entries(mapaWorkers).map(
      ([wid, mod]) => `swarm(action:"model", name:"${wid}", model:"${slugModeloSwarm(mod)}")`,
    );
    try {
      await navigator.clipboard.writeText(linhas.join('\n'));
      aoNotificar('Comandos swarm(action:"model") copiados');
    } catch {
      aoNotificar('Não foi possível acessar a área de transferência');
    }
  }

  async function salvarEEnviar() {
    if (salvando) return;
    setSalvando(true);
    try {
      const alteracoesNos = nos.map(n => ({
        noId: n.id,
        modelo: mapaNos[n.id] ?? parsearModeloEsforco(n.modelo).curto,
      }));
      const res = await calibrarEsforcoLoteApi({
        projeto: estado.manifesto.projeto.slug,
        perfilId: perfilAtivo,
        alteracoesNos,
        esforcoWorkers: mapaWorkers,
        publicarNoMural: publicarMural,
        perfisCustom,
      });
      aoNotificar(
        `Esforços aplicados em ${res.atualizados.length} agente(s)${res.mensagemMuralId ? ' e registrados no Mural' : ''}`,
      );
      await Promise.resolve(aoAtualizar());
      aoFechar();
    } catch (err) {
      aoNotificar(`Erro ao aplicar esforços: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Perfis de Esforço de Agentes"
      onClick={aoFechar}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-3 sm:p-5 overflow-y-auto"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="v-fade-slide w-full max-w-4xl max-h-[90vh] rounded-xl border border-v-accent-dim bg-v-surface shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="px-5 py-3.5 border-b border-v-subtle bg-v-card flex items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-vitral text-base text-v-accent tracking-wider">
              Perfis de Esforço &amp; Modelos dos Agentes
            </h2>
            <p className="text-xs text-v-dim">
              Compare o configurado vs. o último modelo executado no transcript e calibre tudo em 1 clique.
            </p>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="vitral-focus px-2.5 py-1 rounded border border-v-border hover:border-v-accent-dim text-xs text-v-muted"
          >
            Fechar
          </button>
        </div>

        <div className="flex-1 overflow-y-auto vitral-scroll p-5 space-y-5">
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                Perfis Prontos
              </h3>
              <span className="font-mono-vitral text-[11px] text-v-dim">Ativo: {perfilAtivo}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {PERFIS_ESFORCO_PADRAO.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => aplicarPerfilPadrao(p)}
                  className={`vitral-focus text-left p-3 rounded-lg border space-y-1 transition-colors ${
                    perfilAtivo === p.id
                      ? 'border-v-accent bg-v-elev'
                      : 'border-v-subtle bg-v-card hover:border-v-accent-dim'
                  }`}
                >
                  <div className="text-xs font-semibold text-v-accent">{p.nome}</div>
                  <p className="text-[11px] text-v-muted leading-snug">{p.descricao}</p>
                </button>
              ))}
            </div>

            {perfisCustom.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                {perfisCustom.map(pc => (
                  <div
                    key={pc.id}
                    className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                      perfilAtivo === pc.id
                        ? 'border-v-accent bg-v-elev'
                        : 'border-v-subtle bg-v-card'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => aplicarPerfilCustom(pc)}
                      className="vitral-focus text-left min-w-0 flex-1"
                    >
                      <div className="text-xs font-medium text-v-ivory truncate">{pc.nome}</div>
                      <div className="text-[11px] text-v-dim truncate">{pc.descricao}</div>
                    </button>
                    <button
                      type="button"
                      title="Remover perfil custom"
                      onClick={() => removerPerfilCustom(pc.id)}
                      className="vitral-focus text-xs text-v-dim hover:text-v-err px-1.5"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                value={nomeNovoPerfil}
                onChange={e => setNomeNovoPerfil(e.target.value)}
                placeholder="Nome para salvar configuração atual como perfil..."
                className="vitral-focus flex-1 min-w-[220px] bg-v-bg border border-v-border rounded px-2.5 py-1.5 text-xs text-v-ivory"
              />
              <button
                type="button"
                disabled={!nomeNovoPerfil.trim()}
                onClick={salvarComoPerfilCustom}
                className="vitral-focus px-3 py-1.5 rounded border border-v-accent-dim bg-v-card hover:bg-v-elev text-xs text-v-accent disabled:opacity-50"
              >
                + Salvar perfil
              </button>
            </div>
          </section>

          <section className="space-y-2.5">
            <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
              Ajuste por Agente ({nos.length})
            </h3>
            <div className="rounded-lg border border-v-subtle overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-v-card text-v-dim border-b border-v-subtle">
                  <tr>
                    <th className="py-2 px-3">Agente</th>
                    <th className="py-2 px-3">Último Real (Transcript)</th>
                    <th className="py-2 px-3">Família</th>
                    <th className="py-2 px-3">Esforço</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-v-border/40 bg-v-surface">
                  {nos.map(n => {
                    const atualAlvo = mapaNos[n.id] ?? n.modelo;
                    const parsed = parsearModeloEsforco(atualAlvo);
                    return (
                      <tr key={n.id} className="hover:bg-v-card/50">
                        <td className="py-2 px-3">
                          <div className="font-medium text-v-ivory">{n.nome}</div>
                          <div className="font-mono-vitral text-[10px] text-v-dim">
                            {n.tipo} · configurado: {n.modelo}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono-vitral text-[11px]">
                          {n.modeloDetectado ? (
                            <span className={n.divergenciaModelo ? 'text-v-err' : 'text-v-ok'}>
                              {n.modeloDetectado}
                              {n.divergenciaModelo ? ' (divergente)' : ''}
                            </span>
                          ) : (
                            <span className="text-v-dim">-</span>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <div className="inline-flex rounded border border-v-border overflow-hidden">
                            {FAMILIAS_MODELO.map(f => (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => alterarNo(n.id, f.id, parsed.esforco)}
                                className={`vitral-focus px-2 py-1 text-[11px] ${
                                  parsed.familia === f.id
                                    ? 'bg-v-elev text-v-accent font-medium'
                                    : 'bg-v-card text-v-muted hover:text-v-ivory'
                                }`}
                              >
                                {f.label}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="inline-flex rounded border border-v-border overflow-hidden">
                            {NIVEIS_ESFORCO.map(lv => (
                              <button
                                key={lv.id}
                                type="button"
                                onClick={() => alterarNo(n.id, parsed.familia, lv.label)}
                                className={`vitral-focus px-2 py-1 text-[11px] font-mono-vitral ${
                                  parsed.esforco === lv.label
                                    ? 'bg-v-elev text-v-accent font-medium'
                                    : 'bg-v-card text-v-muted hover:text-v-ivory'
                                }`}
                              >
                                {lv.label}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                Esforço Alvo dos Papéis Swarm ({workersDetectados.length})
              </h3>
              <button
                type="button"
                onClick={copiarComandosSwarm}
                className="vitral-focus px-2.5 py-1 rounded border border-v-border bg-v-card hover:border-v-accent-dim text-[11px] font-mono-vitral text-v-accent"
              >
                Copiar comandos swarm model
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {workersDetectados.map(wid => {
                const mod = mapaWorkers[wid] ?? 'Carbon High';
                const parsed = parsearModeloEsforco(mod);
                return (
                  <div
                    key={wid}
                    className="p-2.5 rounded-lg border border-v-subtle bg-v-card flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-mono-vitral font-medium text-v-ivory">@{wid}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={parsed.familia}
                        onChange={e => alterarWorker(wid, e.target.value as FamiliaModeloInfo['id'], parsed.esforco)}
                        className="vitral-focus bg-v-surface border border-v-border rounded px-2 py-1 text-[11px] text-v-ivory"
                      >
                        {FAMILIAS_MODELO.map(f => (
                          <option key={f.id} value={f.id}>
                            {f.label} ({f.cost})
                          </option>
                        ))}
                      </select>
                      <select
                        value={parsed.esforco}
                        onChange={e => alterarWorker(wid, parsed.familia, e.target.value as NivelEsforcoInfo['label'])}
                        className="vitral-focus bg-v-surface border border-v-border rounded px-2 py-1 text-[11px] font-mono-vitral text-v-accent"
                      >
                        {NIVEIS_ESFORCO.map(lv => (
                          <option key={lv.id} value={lv.label}>
                            {lv.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="px-5 py-3 border-t border-v-subtle bg-v-card flex flex-wrap items-center justify-between gap-3 text-xs">
          <label className="inline-flex items-center gap-2 text-v-muted cursor-pointer">
            <input
              type="checkbox"
              checked={publicarMural}
              onChange={e => setPublicarMural(e.target.checked)}
              className="accent-current text-v-accent"
            />
            <span>Publicar calibração no Mural para os times</span>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={aoFechar}
              className="vitral-focus px-3 py-1.5 rounded border border-v-border text-v-muted hover:text-v-ivory"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={salvando}
              onClick={salvarEEnviar}
              className="vitral-focus px-4 py-1.5 rounded border border-v-accent-dim bg-v-crimson text-v-ivory font-medium disabled:opacity-50"
            >
              {salvando ? 'Aplicando...' : 'Aplicar Esforços'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
