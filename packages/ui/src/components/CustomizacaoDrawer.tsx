import type { ConfigCustomizacao } from '../customizacao';

interface Props {
  aberto: boolean;
  config: ConfigCustomizacao;
  aoAlterar: (parcial: Partial<ConfigCustomizacao>) => void;
  aoRestaurar: () => void;
  aoFechar: () => void;
}

function GrupoOpcoes<T extends string>({
  titulo,
  valor,
  opcoes,
  aoSelecionar,
}: {
  titulo: string;
  valor: T;
  opcoes: Array<{ id: T; label: string }>;
  aoSelecionar: (v: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] uppercase tracking-wider text-[#9e9183]">{titulo}</div>
      <div className="flex flex-wrap gap-1.5">
        {opcoes.map(op => (
          <button
            key={op.id}
            type="button"
            onClick={() => aoSelecionar(op.id)}
            className={`vitral-focus px-2.5 py-1 rounded border text-xs transition-colors ${
              valor === op.id
                ? 'border-[#e2ba5d] bg-[#29211f] text-[#e2ba5d] font-medium'
                : 'border-[#463a35] bg-[#1c1616] text-[#bfb3a4] hover:border-[#8a642c] hover:text-[#f2e7ce]'
            }`}
          >
            {op.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function ToggleOpcao({
  titulo,
  descricao,
  ativo,
  aoAlternar,
}: {
  titulo: string;
  descricao: string;
  ativo: boolean;
  aoAlternar: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => aoAlternar(!ativo)}
      className="vitral-focus w-full text-left p-2.5 rounded-md border border-white/[0.08] bg-[#1c1616] hover:border-[#8a642c] flex items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <div className="text-xs font-medium text-[#f2e7ce]">{titulo}</div>
        <div className="text-[11px] text-[#9e9183]">{descricao}</div>
      </div>
      <span
        className={`font-mono-vitral text-[11px] px-2 py-0.5 rounded border shrink-0 ${
          ativo
            ? 'border-[#7be08a]/60 bg-[#7be08a]/15 text-[#7be08a]'
            : 'border-[#463a35] bg-[#110d0e] text-[#9e9183]'
        }`}
      >
        {ativo ? 'Ativo' : 'Off'}
      </span>
    </button>
  );
}

export function CustomizacaoDrawer({
  aberto,
  config,
  aoAlterar,
  aoRestaurar,
  aoFechar,
}: Props) {
  if (!aberto) return null;

  return (
    <>
      <div onClick={aoFechar} className="fixed inset-0 z-40 bg-black/25" />
      <aside className="v-drawer-in fixed top-0 right-0 bottom-0 z-50 w-full max-w-md bg-[#110d0e]/98 backdrop-blur border-l border-[#8a642c] shadow-2xl flex flex-col">
        <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#1c1616] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-vitral text-base text-[#e2ba5d] tracking-wider">Customizar Vitral</h2>
            <p className="text-xs text-[#9e9183]">Ajuste conexões, layout, densidade e leitura ao vivo.</p>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="vitral-focus px-2.5 py-1 rounded border border-[#463a35] hover:border-[#8a642c] text-xs text-[#bfb3a4]"
          >
            Fechar
          </button>
        </div>

        <div className="flex-1 overflow-y-auto vitral-scroll p-5 space-y-5">
          <section className="space-y-3 p-3.5 rounded-lg border border-white/[0.08] bg-[#110d0e]">
            <h3 className="font-serif-vitral text-xs text-[#e2ba5d] uppercase tracking-wider">
              Conexões do Orquestrador
            </h3>
            <GrupoOpcoes
              titulo="Estilo das Linhas"
              valor={config.estiloConexao}
              opcoes={[
                { id: 'hover', label: 'Só no hover / ativo' },
                { id: 'solida', label: 'Sólida limpa' },
                { id: 'pulso', label: 'Destaque ativo' },
                { id: 'tracejada', label: 'Tracejada' },
                { id: 'oculta', label: 'Sem linhas' },
              ]}
              aoSelecionar={v => aoAlterar({ estiloConexao: v })}
            />
            <GrupoOpcoes
              titulo="Geometria"
              valor={config.formaConexao}
              opcoes={[
                { id: 'curva', label: 'Curva suave' },
                { id: 'reta', label: 'Linha reta' },
                { id: 'ortogonal', label: 'Ortogonal' },
              ]}
              aoSelecionar={v => aoAlterar({ formaConexao: v })}
            />
            <GrupoOpcoes
              titulo="Intensidade"
              valor={config.opacidadeConexao}
              opcoes={[
                { id: 'sutil', label: 'Sutil' },
                { id: 'normal', label: 'Normal' },
                { id: 'forte', label: 'Forte' },
              ]}
              aoSelecionar={v => aoAlterar({ opacidadeConexao: v })}
            />
          </section>

          <section className="space-y-3 p-3.5 rounded-lg border border-white/[0.08] bg-[#110d0e]">
            <h3 className="font-serif-vitral text-xs text-[#e2ba5d] uppercase tracking-wider">
              Hub Espacial &amp; Limpeza Visual
            </h3>
            <GrupoOpcoes
              titulo="Organização dos Nós"
              valor={config.layoutHub}
              opcoes={[
                { id: 'hub-lateral', label: 'Hub Lateral' },
                { id: 'orbital', label: 'Orbital' },
                { id: 'grade', label: 'Grade Organizada' },
              ]}
              aoSelecionar={v => aoAlterar({ layoutHub: v })}
            />
            <GrupoOpcoes
              titulo="Cards no Espaço"
              valor={config.modoCardHub}
              opcoes={[
                { id: 'hover-expand', label: 'Expandir ao passar mouse' },
                { id: 'detalhado', label: 'Sempre detalhado' },
                { id: 'compacto', label: 'Sempre limpo' },
              ]}
              aoSelecionar={v => aoAlterar({ modoCardHub: v })}
            />
            <ToggleOpcao
              titulo="Expandir Dock inferior ao passar o mouse"
              descricao="Abre a gaveta sem precisar clicar e recolhe ao tirar o ponteiro."
              ativo={config.dockHover}
              aoAlternar={v => aoAlterar({ dockHover: v })}
            />
            <ToggleOpcao
              titulo="Abrir Inspetor automaticamente ao entrar na Torre"
              descricao="Desligado deixa o espaço livre até você clicar em um agente."
              ativo={config.inspetorInicial}
              aoAlternar={v => aoAlterar({ inspetorInicial: v })}
            />
          </section>

          <section className="space-y-3 p-3.5 rounded-lg border border-white/[0.08] bg-[#110d0e]">
            <h3 className="font-serif-vitral text-xs text-[#e2ba5d] uppercase tracking-wider">
              Atmosfera &amp; Leitura
            </h3>
            <GrupoOpcoes
              titulo="Fundo do Espaço"
              valor={config.fundoEspaco}
              opcoes={[
                { id: 'pontos', label: 'Pontos dourados' },
                { id: 'grade', label: 'Grade fina' },
                { id: 'liso', label: 'Liso escuro' },
              ]}
              aoSelecionar={v => aoAlterar({ fundoEspaco: v })}
            />
            <GrupoOpcoes
              titulo="Animações"
              valor={config.animacoes}
              opcoes={[
                { id: 'suaves', label: 'Suaves' },
                { id: 'minimas', label: 'Mínimas' },
              ]}
              aoSelecionar={v => aoAlterar({ animacoes: v })}
            />
            <GrupoOpcoes
              titulo="Escala de Fonte"
              valor={config.escalaFonte}
              opcoes={[
                { id: 'compacto', label: 'Compacto' },
                { id: 'confortavel', label: 'Confortável' },
                { id: 'amplo', label: 'Amplo' },
              ]}
              aoSelecionar={v => aoAlterar({ escalaFonte: v })}
            />
            <ToggleOpcao
              titulo="Mostrar números de atalho [1..9] nas abas"
              descricao="Exibe a dica de teclado ao lado do nome de cada aba."
              ativo={config.mostrarAtalhosAbas}
              aoAlternar={v => aoAlterar({ mostrarAtalhosAbas: v })}
            />
          </section>
        </div>

        <div className="px-5 py-3 border-t border-white/[0.08] bg-[#1c1616] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={aoRestaurar}
            className="vitral-focus px-3 py-1.5 rounded border border-[#463a35] hover:border-[#8a642c] text-xs text-[#bfb3a4]"
          >
            Restaurar padrão
          </button>
          <span className="text-[11px] font-mono-vitral text-[#7be08a]">Salvo automaticamente</span>
        </div>
      </aside>
    </>
  );
}
