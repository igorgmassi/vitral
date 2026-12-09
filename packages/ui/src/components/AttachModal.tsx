import { useState, type FormEvent } from 'react';
import { anexarProjetoApi, detectarPastaApi } from '../api';

const NUCLEOS = [
  'Guia de Arquitetura',
  'Descoberta/Board',
  'Operações/Ambiente',
  'Radar de PRs',
  'Mentor Didático',
];

interface Props {
  aberto: boolean;
  aoFechar: () => void;
  aoNotificar: (msg: string) => void;
  aoAtualizar: () => void;
}

export function AttachModal({ aberto, aoFechar, aoNotificar, aoAtualizar }: Props) {
  const [nome, setNome] = useState('Meu Projeto');
  const [caminho, setCaminho] = useState('');
  const [repos, setRepos] = useState('app-api, app-web');
  const [branchBase, setBranchBase] = useState('main');
  const [stacks, setStacks] = useState('Node/TS, React');
  const [modo, setModo] = useState<'hibrido' | 'externo'>('hibrido');
  const [adaptador, setAdaptador] = useState('local-markdown');
  const [autonomia, setAutonomia] = useState('local-apenas');
  const [nucleos, setNucleos] = useState<string[]>([
    'Guia de Arquitetura',
    'Descoberta/Board',
    'Operações/Ambiente',
    'Mentor Didático',
  ]);
  const [salvando, setSalvando] = useState(false);
  const [detectando, setDetectando] = useState(false);

  if (!aberto) return null;

  async function detectarPasta() {
    const dir = caminho.trim();
    if (!dir) {
      aoNotificar('Informe o caminho da pasta para detectar');
      return;
    }
    setDetectando(true);
    try {
      const res = await detectarPastaApi(dir);
      setNome(res.nomeSugerido);
      setRepos(res.repositorios.map(r => r.nome).join(', '));
      if (res.repositorios[0]?.branchBase) setBranchBase(res.repositorios[0].branchBase);
      if (res.stacks.length > 0) setStacks(res.stacks.join(', '));
      setAdaptador(res.adaptadorSugerido);
      aoNotificar(`Detectado(s) ${res.repositorios.length} repositório(s) em ${res.nomeSugerido}`);
    } catch (err) {
      aoNotificar(`Falha ao detectar: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDetectando(false);
    }
  }

  const slug = nome
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'projeto';

  const listaRepos = repos
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  const manifestoPreview = {
    schema: 'vitral.projeto/v1',
    projeto: {
      nome,
      slug,
      stacks: stacks
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
    },
    repositorios: listaRepos.map(r => ({ nome: r, caminho: `./${r}`, branchBase })),
    equipe: {
      orquestrador: true,
      timesPadrao: listaRepos.length > 1 ? 2 : 1,
      nucleosAtivos: nucleos,
      integrarSwarmNativo: true,
    },
    board: { adaptador },
    politica: { autonomia, exigirAprParaMerge: true, exigirEvidenciaVisual: true },
  };

  function toggleNucleo(n: string) {
    setNucleos(prev => (prev.includes(n) ? prev.filter(x => x !== n) : [...prev, n]));
  }

  async function aoSalvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      const res = await anexarProjetoApi({
        nome,
        caminho: caminho.trim() || undefined,
        repositorios: listaRepos,
        branchBase,
        stacks: manifestoPreview.projeto.stacks,
        modo,
        adaptador,
        autonomia,
        nucleosAtivos: nucleos,
      });
      aoNotificar(`Projeto "${res.entrada.nome}" anexado com sucesso`);
      aoFechar();
      aoAtualizar();
    } catch (err) {
      aoNotificar(`Erro ao anexar: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Anexar Projeto ao Core"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-4xl bg-v-surface border border-v-accent-dim rounded-lg shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-3 border-b border-v-subtle bg-v-card">
          <div>
            <h2 className="font-serif-vitral text-base text-v-accent tracking-wider">Anexar Projeto ao Core</h2>
            <p className="text-xs text-v-dim">Estado operacional isolado fora do Git em ~/.vitral/projetos/.</p>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="vitral-focus px-2.5 py-1 rounded border border-v-border hover:border-v-accent-dim text-xs text-v-muted"
          >
            Fechar
          </button>
        </div>

        <form onSubmit={aoSalvar} className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-5">
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-v-muted mb-1">Nome do Projeto</label>
              <input
                type="text"
                required
                value={nome}
                onChange={e => setNome(e.target.value)}
                className="vitral-focus w-full bg-v-card border border-v-border rounded px-2.5 py-1.5 text-xs text-v-ivory"
              />
            </div>
            <div>
              <label className="block text-xs text-v-muted mb-1">Caminho Raiz no Disco (opcional)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={caminho}
                  onChange={e => setCaminho(e.target.value)}
                  placeholder="Ex.: D:\projetos\meu-app"
                  className="vitral-focus flex-1 bg-v-card border border-v-border rounded px-2.5 py-1.5 text-xs font-mono-vitral text-v-ivory"
                />
                <button
                  type="button"
                  disabled={detectando}
                  onClick={detectarPasta}
                  className="vitral-focus px-2.5 py-1.5 rounded border border-v-accent-dim bg-v-elev hover:bg-v-elev text-xs text-v-accent whitespace-nowrap"
                >
                  {detectando ? 'Lendo...' : 'Detectar Git/Stacks'}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs text-v-muted mb-1">Repositórios (vírgula)</label>
                <input
                  type="text"
                  required
                  value={repos}
                  onChange={e => setRepos(e.target.value)}
                  className="vitral-focus w-full bg-v-card border border-v-border rounded px-2.5 py-1.5 text-xs font-mono-vitral text-v-ivory"
                />
              </div>
              <div>
                <label className="block text-xs text-v-muted mb-1">Branch Base</label>
                <input
                  type="text"
                  required
                  value={branchBase}
                  onChange={e => setBranchBase(e.target.value)}
                  className="vitral-focus w-full bg-v-card border border-v-border rounded px-2.5 py-1.5 text-xs font-mono-vitral text-v-ivory"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs text-v-muted mb-1">Stacks</label>
                <input
                  type="text"
                  value={stacks}
                  onChange={e => setStacks(e.target.value)}
                  className="vitral-focus w-full bg-v-card border border-v-border rounded px-2.5 py-1.5 text-xs text-v-ivory"
                />
              </div>
              <div>
                <label className="block text-xs text-v-muted mb-1">Modo do Manifesto</label>
                <select
                  value={modo}
                  onChange={e => setModo(e.target.value as 'hibrido' | 'externo')}
                  className="vitral-focus w-full bg-v-card border border-v-border rounded px-2.5 py-1.5 text-xs text-v-ivory"
                >
                  <option value="hibrido">Híbrido (.vitral/projeto.json)</option>
                  <option value="externo">100% Externo</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs text-v-muted mb-1">Adaptador de Board</label>
                <select
                  value={adaptador}
                  onChange={e => setAdaptador(e.target.value)}
                  className="vitral-focus w-full bg-v-card border border-v-border rounded px-2.5 py-1.5 text-xs text-v-ivory"
                >
                  <option value="local-markdown">Local / Markdown</option>
                  <option value="github">GitHub (gh CLI)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-v-muted mb-1">Autonomia</label>
                <select
                  value={autonomia}
                  onChange={e => setAutonomia(e.target.value)}
                  className="vitral-focus w-full bg-v-card border border-v-border rounded px-2.5 py-1.5 text-xs text-v-ivory"
                >
                  <option value="local-apenas">100% Local</option>
                  <option value="pr-assistido">PR Assistido</option>
                </select>
              </div>
            </div>
            <div>
              <span className="block text-xs text-v-muted mb-1.5">Núcleos Especializados</span>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {NUCLEOS.map(n => (
                  <label
                    key={n}
                    className="flex items-center gap-2 bg-v-card border border-v-border rounded px-2.5 py-1.5 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={nucleos.includes(n)}
                      onChange={() => toggleNucleo(n)}
                      className="accent-v-accent"
                    />
                    <span>{n}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between bg-v-bg border border-v-border rounded p-3">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-v-accent">Manifesto Declarativo</span>
                <span className="font-mono-vitral text-xs text-v-dim">
                  {modo === 'hibrido' ? '.vitral/projeto.json' : `~/.vitral/projetos/${slug}/projeto.json`}
                </span>
              </div>
              <pre className="font-mono-vitral text-xs text-v-ivory bg-v-surface border border-v-border rounded p-2.5 overflow-x-auto max-h-[280px] vitral-scroll">
                {JSON.stringify(manifestoPreview, null, 2)}
              </pre>
            </div>
            <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-v-border">
              <button
                type="button"
                onClick={aoFechar}
                className="vitral-focus px-3 py-1.5 rounded border border-v-border text-xs text-v-muted"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="vitral-focus px-4 py-1.5 rounded border border-v-accent-dim bg-v-crimson hover:bg-v-crimson text-xs font-medium text-v-ivory"
              >
                {salvando ? 'Anexando...' : 'Anexar projeto'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
