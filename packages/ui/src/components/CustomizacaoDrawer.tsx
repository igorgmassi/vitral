import { useState } from 'react';
import {
  PRESETS_UI,
  exportarCustomizacaoJson,
  importarCustomizacaoJson,
  type AcentoVitral,
  type ConfigCustomizacao,
  type HudWidgetsConfig,
  type TemaVitral,
} from '../customizacao';
import type { VisaoAtiva } from '../types';

interface Props {
  aberto: boolean;
  config: ConfigCustomizacao;
  aoAlterar: (parcial: Partial<ConfigCustomizacao>) => void;
  aoRestaurar: () => void;
  aoFechar: () => void;
  aoNotificar?: (msg: string) => void;
}

type AbaStudio = 'aparencia' | 'hud' | 'layout' | 'hub' | 'presets';

const TEMAS_CATALOGO: Array<{
  id: TemaVitral;
  nome: string;
  descricao: string;
  swatchBg: string;
  swatchCard: string;
  swatchAccent: string;
}> = [
  {
    id: 'vitral-classico',
    nome: 'Vitral Clássico',
    descricao: 'Pedra escura & ouro velho',
    swatchBg: '#080607',
    swatchCard: '#1c1616',
    swatchAccent: '#e2ba5d',
  },
  {
    id: 'aurora-estelar',
    nome: 'Aurora Estelar',
    descricao: 'Cósmico azul & ciano aurora',
    swatchBg: '#04070f',
    swatchCard: '#10182b',
    swatchAccent: '#5ce1e6',
  },
  {
    id: 'cyber-vitral',
    nome: 'Cyber Vitral',
    descricao: 'Ônix profundo & ouro solar',
    swatchBg: '#06060b',
    swatchCard: '#151726',
    swatchAccent: '#f3c969',
  },
  {
    id: 'obsidiana-linear',
    nome: 'Obsidiana Linear',
    descricao: 'Grafite neutro & violeta',
    swatchBg: '#09090b',
    swatchCard: '#18181c',
    swatchAccent: '#a78bfa',
  },
  {
    id: 'esmeralda-comando',
    nome: 'Esmeralda Comando',
    descricao: 'Noturno técnico & verde',
    swatchBg: '#050a09',
    swatchCard: '#111f1c',
    swatchAccent: '#4ade80',
  },
  {
    id: 'pergaminho-claro',
    nome: 'Pergaminho Claro',
    descricao: 'Modo claro executivo',
    swatchBg: '#f5f1e8',
    swatchCard: '#ffffff',
    swatchAccent: '#8f6216',
  },
  {
    id: 'alto-contraste',
    nome: 'Alto Contraste',
    descricao: 'Legibilidade WCAG AAA',
    swatchBg: '#000000',
    swatchCard: '#121212',
    swatchAccent: '#ffd452',
  },
];

const ACENTOS_CATALOGO: Array<{ id: AcentoVitral; label: string; cor: string }> = [
  { id: 'tema', label: 'Do tema', cor: '' },
  { id: 'ouro', label: 'Ouro', cor: '#e2ba5d' },
  { id: 'carmim', label: 'Carmim', cor: '#e86b7a' },
  { id: 'ciano', label: 'Ciano', cor: '#5cc8f5' },
  { id: 'esmeralda', label: 'Esmeralda', cor: '#4ade80' },
  { id: 'violeta', label: 'Violeta', cor: '#a78bfa' },
  { id: 'custom', label: 'Personalizada', cor: '' },
];

const ABAS_DISPONIVEIS: Array<{ id: VisaoAtiva; label: string }> = [
  { id: 'torre', label: 'Torre Espacial' },
  { id: 'ordens', label: 'Esteira ORD' },
  { id: 'revisao', label: 'Pronto p/ Revisão' },
  { id: 'aprovacoes', label: 'Central APR' },
  { id: 'evidencias', label: 'Evidências' },
  { id: 'mural', label: 'Mural & Regras' },
  { id: 'swarm', label: 'Swarm' },
  { id: 'git', label: 'Repositórios & Git' },
  { id: 'biblioteca', label: 'Biblioteca' },
  { id: 'finops', label: 'FinOps & OTel' },
];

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
      <div className="text-[11px] uppercase tracking-wider text-v-dim">{titulo}</div>
      <div className="flex flex-wrap gap-1.5">
        {opcoes.map(op => (
          <button
            key={op.id}
            type="button"
            onClick={() => aoSelecionar(op.id)}
            className={`vitral-focus px-2.5 py-1 rounded-full border text-xs transition-colors ${
              valor === op.id
                ? 'border-v-accent bg-v-elev text-v-accent font-medium'
                : 'border-v-border bg-v-card text-v-muted hover:border-v-accent-dim hover:text-v-ivory'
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
      className="vitral-focus w-full text-left p-2.5 rounded-xl border border-v-subtle bg-v-card hover:border-v-accent-dim flex items-center justify-between gap-3 transition-colors"
    >
      <div className="min-w-0">
        <div className="text-xs font-medium text-v-ivory">{titulo}</div>
        <div className="text-[11px] text-v-dim">{descricao}</div>
      </div>
      <span
        className={`font-mono-vitral text-[10px] px-2.5 py-0.5 rounded-full border shrink-0 ${
          ativo
            ? 'border-v-ok/60 bg-v-ok/15 text-v-ok'
            : 'border-v-border bg-v-surface text-v-dim'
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
  aoNotificar,
}: Props) {
  const [aba, setAba] = useState<AbaStudio>('aparencia');
  const [jsonImport, setJsonImport] = useState('');
  const [erroImport, setErroImport] = useState<string | null>(null);

  if (!aberto) return null;

  function alternarVisibilidadeAba(id: VisaoAtiva) {
    if (id === 'torre') return;
    const ocultas = new Set(config.abasOcultas);
    if (ocultas.has(id)) ocultas.delete(id);
    else ocultas.add(id);
    const lista = Array.from(ocultas);
    const proxInicial = ocultas.has(config.abaInicial) ? 'torre' : config.abaInicial;
    aoAlterar({ abasOcultas: lista, abaInicial: proxInicial });
  }

  function atualizarWidget<K extends keyof HudWidgetsConfig>(chave: K, valor: HudWidgetsConfig[K]) {
    aoAlterar({
      hudWidgets: {
        ...config.hudWidgets,
        [chave]: valor,
      },
    });
  }

  async function copiarJson() {
    const payload = exportarCustomizacaoJson(config);
    try {
      await navigator.clipboard.writeText(payload);
      aoNotificar?.('Preset JSON copiado para a área de transferência');
    } catch {
      setJsonImport(payload);
      aoNotificar?.('JSON colocado na caixa abaixo para cópia manual');
    }
  }

  function aplicarJsonImportado() {
    try {
      setErroImport(null);
      const parsed = importarCustomizacaoJson(jsonImport);
      aoAlterar(parsed);
      setJsonImport('');
      aoNotificar?.('Customização importada e aplicada');
    } catch (e) {
      setErroImport(e instanceof Error ? e.message : 'JSON inválido');
    }
  }

  return (
    <>
      <div onClick={aoFechar} className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px]" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Studio de Customização do Vitral"
        className="v-drawer-in fixed top-2 right-2 bottom-2 z-50 w-full max-w-lg rounded-3xl v-hud-island flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-v-subtle bg-v-card/70 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-vitral text-base text-v-accent tracking-wider">✦ Studio UI</h2>
            <p className="text-xs text-v-dim">Personalize absolutamente tudo: HUD, formas, brilho, temas e nós.</p>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="vitral-focus px-3 py-1 rounded-full border border-v-border hover:border-v-accent-dim text-xs text-v-muted"
          >
            Fechar
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Seções de customização"
          className="px-4 py-2 border-b border-v-subtle bg-v-surface/60 flex items-center gap-1.5 overflow-x-auto v-scroll-hidden text-xs"
        >
          {(
            [
              ['aparencia', 'Aparência'],
              ['hud', 'HUD & Widgets'],
              ['layout', 'Layout'],
              ['hub', 'Torre & Nós'],
              ['presets', 'Presets'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={aba === id}
              onClick={() => setAba(id)}
              className={`vitral-focus px-3 py-1.5 rounded-full border whitespace-nowrap transition-colors ${
                aba === id
                  ? 'border-v-accent bg-v-elev text-v-accent font-medium'
                  : 'border-v-border/70 bg-v-card/70 text-v-muted hover:text-v-ivory'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto vitral-scroll p-4 space-y-4">
          {aba === 'aparencia' && (
            <>
              <section className="space-y-2.5 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                  Tema da Interface (7 estilos)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {TEMAS_CATALOGO.map(t => {
                    const ativo = config.tema === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => aoAlterar({ tema: t.id })}
                        className={`vitral-focus text-left p-2.5 rounded-xl border flex items-center gap-2.5 transition-colors ${
                          ativo
                            ? 'border-v-accent bg-v-elev'
                            : 'border-v-subtle bg-v-card/80 hover:border-v-accent-dim'
                        }`}
                      >
                        <span
                          className="w-8 h-8 rounded-full border border-white/15 shrink-0 flex items-center justify-center"
                          style={{ backgroundColor: t.swatchBg }}
                        >
                          <span
                            className="w-4 h-4 rounded-full border"
                            style={{ backgroundColor: t.swatchCard, borderColor: t.swatchAccent }}
                          />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-v-ivory truncate">{t.nome}</div>
                          <div className="text-[11px] text-v-dim truncate">{t.descricao}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-3 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                  Cor de Acento, Glow &amp; Vidro
                </h3>
                <div className="space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider text-v-dim">Cor de Destaque</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ACENTOS_CATALOGO.map(ac => (
                      <button
                        key={ac.id}
                        type="button"
                        onClick={() => aoAlterar({ acento: ac.id })}
                        className={`vitral-focus inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs ${
                          config.acento === ac.id
                            ? 'border-v-accent bg-v-elev text-v-accent font-medium'
                            : 'border-v-border bg-v-card text-v-muted hover:text-v-ivory'
                        }`}
                      >
                        {ac.cor && (
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/30"
                            style={{ backgroundColor: ac.cor }}
                          />
                        )}
                        <span>{ac.label}</span>
                      </button>
                    ))}
                    {config.acento === 'custom' && (
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-v-accent-dim bg-v-card text-xs text-v-ivory cursor-pointer">
                        <input
                          type="color"
                          value={config.acentoCustomHex}
                          onChange={e => aoAlterar({ acentoCustomHex: e.target.value })}
                          className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                          aria-label="Escolher cor personalizada"
                        />
                        <span className="font-mono-vitral text-[11px]">{config.acentoCustomHex}</span>
                      </label>
                    )}
                  </div>
                </div>

                <GrupoOpcoes
                  titulo="Intensidade de Glow"
                  valor={config.intensidadeGlow}
                  opcoes={[
                    { id: 'desligado', label: 'Desligado' },
                    { id: 'sutil', label: 'Sutil' },
                    { id: 'futurista', label: 'Futurista' },
                    { id: 'intenso', label: 'Intenso' },
                  ]}
                  aoSelecionar={v => aoAlterar({ intensidadeGlow: v })}
                />

                <GrupoOpcoes
                  titulo="Vidro / Blur"
                  valor={config.intensidadeVidro}
                  opcoes={[
                    { id: 'leve', label: 'Leve' },
                    { id: 'medio', label: 'Médio' },
                    { id: 'forte', label: 'Forte' },
                  ]}
                  aoSelecionar={v => aoAlterar({ intensidadeVidro: v })}
                />

                <GrupoOpcoes
                  titulo="Cantos e Bordas"
                  valor={config.raioBorda}
                  opcoes={[
                    { id: 'reto', label: 'Reto' },
                    { id: 'padrao', label: 'Padrão' },
                    { id: 'suave', label: 'Suave' },
                    { id: 'futurista', label: 'Futurista' },
                  ]}
                  aoSelecionar={v => aoAlterar({ raioBorda: v })}
                />
              </section>

              <section className="space-y-3 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                  Tipografia, Densidade &amp; Movimento
                </h3>
                <GrupoOpcoes
                  titulo="Estilo Tipográfico"
                  valor={config.tipografia}
                  opcoes={[
                    { id: 'editorial', label: 'Editorial (Cinzel)' },
                    { id: 'tecnica', label: 'Técnico (Sans)' },
                  ]}
                  aoSelecionar={v => aoAlterar({ tipografia: v })}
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
                <GrupoOpcoes
                  titulo="Densidade"
                  valor={config.densidade}
                  opcoes={[
                    { id: 'compacta', label: 'Compacta' },
                    { id: 'balanceada', label: 'Balanceada' },
                    { id: 'espacosa', label: 'Espaçosa' },
                  ]}
                  aoSelecionar={v => aoAlterar({ densidade: v })}
                />
                <GrupoOpcoes
                  titulo="Superfície dos Painéis"
                  valor={config.superficie}
                  opcoes={[
                    { id: 'vidro', label: 'Vidro fosco' },
                    { id: 'solido', label: 'Sólido opaco' },
                    { id: 'minimal', label: 'Minimalista' },
                  ]}
                  aoSelecionar={v => aoAlterar({ superficie: v })}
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
              </section>
            </>
          )}

          {aba === 'hud' && (
            <>
              <section className="space-y-3 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                  Formato da HUD Principal
                </h3>
                <GrupoOpcoes
                  titulo="Estilo da HUD"
                  valor={config.estiloHud}
                  opcoes={[
                    { id: 'flutuante', label: 'Flutuante (Ilhas)' },
                    { id: 'compacta', label: 'Compacta' },
                    { id: 'classica', label: 'Clássica' },
                  ]}
                  aoSelecionar={v => aoAlterar({ estiloHud: v })}
                />
              </section>

              <section className="space-y-2 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider mb-1">
                  Widgets &amp; Informações Visíveis
                </h3>
                <ToggleOpcao
                  titulo="Relógio ao vivo na HUD"
                  descricao="Exibe a hora atual (HH:MM) no chip de telemetria."
                  ativo={config.hudWidgets.mostrarRelogio}
                  aoAlternar={v => atualizarWidget('mostrarRelogio', v)}
                />
                <ToggleOpcao
                  titulo="Telemetria de Tokens &amp; Cache"
                  descricao="Mostra consumo de entrada e taxa de cache na HUD e rodapé."
                  ativo={config.hudWidgets.mostrarTelemetriaTokens}
                  aoAlternar={v => atualizarWidget('mostrarTelemetriaTokens', v)}
                />
                <ToggleOpcao
                  titulo="Contadores globais (ativos / ORD / APR)"
                  descricao="Exibe o resumo vivo de agentes, ordens e aprovações."
                  ativo={config.hudWidgets.mostrarContadoresProjetos}
                  aoAlternar={v => atualizarWidget('mostrarContadoresProjetos', v)}
                />
                <ToggleOpcao
                  titulo="Seletor rápido de projetos"
                  descricao="Mostra a pílula de projetos anexados diretamente na HUD."
                  ativo={config.hudWidgets.mostrarBarraProjetos}
                  aoAlternar={v => atualizarWidget('mostrarBarraProjetos', v)}
                />
                <ToggleOpcao
                  titulo="Botão tmux"
                  descricao="Atalho para abrir o terminal tmux embarcado na HUD."
                  ativo={config.hudWidgets.mostrarBotaoTmux}
                  aoAlternar={v => atualizarWidget('mostrarBotaoTmux', v)}
                />
                <ToggleOpcao
                  titulo="Botão PWA"
                  descricao="Atalho para pareamento remoto e notificações mobile."
                  ativo={config.hudWidgets.mostrarBotaoPwa}
                  aoAlternar={v => atualizarWidget('mostrarBotaoPwa', v)}
                />
                <ToggleOpcao
                  titulo="Botões do Core (Painel Core / Despachar)"
                  descricao="Controles rápidos de governança estrela na Torre multi-projetos."
                  ativo={config.hudWidgets.mostrarBotaoCore}
                  aoAlternar={v => atualizarWidget('mostrarBotaoCore', v)}
                />
                <ToggleOpcao
                  titulo="Rótulos de seção no canvas"
                  descricao="Exibe textos guia TIMES, HUB CENTRAL e NÚCLEOS no espaço."
                  ativo={config.hudWidgets.mostrarRotulosCanvas}
                  aoAlternar={v => atualizarWidget('mostrarRotulosCanvas', v)}
                />
                <ToggleOpcao
                  titulo="Constelação livre sem molduras (Todos)"
                  descricao="Remove os retângulos dos projetos exibindo clusters orgânicos."
                  ativo={config.hudWidgets.semMoldurasTodos}
                  aoAlternar={v => atualizarWidget('semMoldurasTodos', v)}
                />
              </section>
            </>
          )}

          {aba === 'layout' && (
            <>
              <section className="space-y-3 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                  Navegação &amp; Favoritos
                </h3>
                <GrupoOpcoes
                  titulo="Estilo da Barra de Navegação"
                  valor={config.modoNavegacao}
                  opcoes={[
                    { id: 'abas-topo', label: 'Abas no topo' },
                    { id: 'rail-lateral', label: 'Rail lateral no hover' },
                  ]}
                  aoSelecionar={v => aoAlterar({ modoNavegacao: v })}
                />
                <GrupoOpcoes
                  titulo="Favoritos"
                  valor={config.posicaoFavoritos}
                  opcoes={[
                    { id: 'barra-topo', label: 'Faixa fixa no topo' },
                    { id: 'hover-topo', label: 'Compacto no hover' },
                    { id: 'somente-cmdk', label: 'Só no Ctrl+K' },
                  ]}
                  aoSelecionar={v => aoAlterar({ posicaoFavoritos: v })}
                />
                <div className="space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider text-v-dim">Aba Inicial ao Abrir</div>
                  <select
                    value={config.abaInicial}
                    onChange={e => aoAlterar({ abaInicial: e.target.value as VisaoAtiva })}
                    className="vitral-focus w-full bg-v-card border border-v-border rounded-xl px-2.5 py-1.5 text-xs text-v-ivory"
                  >
                    {ABAS_DISPONIVEIS.filter(a => !config.abasOcultas.includes(a.id)).map(a => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
              </section>

              <section className="space-y-2.5 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                  Abas Visíveis
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ABAS_DISPONIVEIS.map(a => {
                    const fixa = a.id === 'torre';
                    const visivel = !config.abasOcultas.includes(a.id);
                    return (
                      <label
                        key={a.id}
                        className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border text-xs ${
                          fixa
                            ? 'border-v-subtle bg-v-card/50 text-v-dim cursor-not-allowed'
                            : 'border-v-subtle bg-v-card text-v-ivory cursor-pointer hover:border-v-accent-dim'
                        }`}
                      >
                        <span className="truncate">{a.label}</span>
                        <input
                          type="checkbox"
                          disabled={fixa}
                          checked={visivel}
                          onChange={() => alternarVisibilidadeAba(a.id)}
                          className="accent-current text-v-accent"
                        />
                      </label>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-2.5 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                  Comportamento &amp; Foco
                </h3>
                <ToggleOpcao
                  titulo="Modo Foco / Zen (atalho Z)"
                  descricao="Oculta topo e Dock inferior deixando o conteúdo em tela cheia."
                  ativo={config.modoZen}
                  aoAlternar={v => aoAlterar({ modoZen: v })}
                />
                <ToggleOpcao
                  titulo="Expandir Dock inferior ao passar o mouse"
                  descricao="Abre a gaveta sem precisar clicar e recolhe ao tirar o ponteiro."
                  ativo={config.dockHover}
                  aoAlternar={v => aoAlterar({ dockHover: v })}
                />
                <ToggleOpcao
                  titulo="Mostrar números de atalho [1..9] nas abas"
                  descricao="Exibe a dica de teclado ao lado do nome de cada aba."
                  ativo={config.mostrarAtalhosAbas}
                  aoAlternar={v => aoAlterar({ mostrarAtalhosAbas: v })}
                />
              </section>
            </>
          )}

          {aba === 'hub' && (
            <>
              <section className="space-y-3 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                  Forma dos Nós &amp; Fundo Cósmico
                </h3>
                <GrupoOpcoes
                  titulo="Forma dos Nós na Torre"
                  valor={config.formaNoTorre}
                  opcoes={[
                    { id: 'capsula', label: 'Cápsula' },
                    { id: 'orbe', label: 'Orbe Estelar' },
                    { id: 'holo', label: 'Holograma' },
                    { id: 'anel', label: 'Anel Orbital' },
                    { id: 'cristal', label: 'Cristal' },
                    { id: 'cartao', label: 'Cartão' },
                  ]}
                  aoSelecionar={v => aoAlterar({ formaNoTorre: v })}
                />
                <GrupoOpcoes
                  titulo="Disposição dos Projetos (Todos)"
                  valor={config.layoutProjetosTodos}
                  opcoes={[
                    { id: 'sistema-orbital', label: 'Sistema Orbital' },
                    { id: 'galaxia-espiral', label: 'Espiral Galáctica' },
                    { id: 'arco-estelar', label: 'Arco Estelar' },
                    { id: 'constelacao-livre', label: 'Constelação Livre' },
                    { id: 'lado-a-lado', label: 'Lado a Lado' },
                    { id: 'empilhado', label: 'Empilhado' },
                  ]}
                  aoSelecionar={v => aoAlterar({ layoutProjetosTodos: v })}
                />
                <GrupoOpcoes
                  titulo="Geometria Interna dos Projetos"
                  valor={config.geometriaSetorTodos}
                  opcoes={[
                    { id: 'orbital', label: 'Orbital' },
                    { id: 'arco-organico', label: 'Arco Orgânico' },
                    { id: 'colunas', label: 'Colunas' },
                  ]}
                  aoSelecionar={v => aoAlterar({ geometriaSetorTodos: v })}
                />
                <GrupoOpcoes
                  titulo="Aura / Luz dos Projetos"
                  valor={config.estiloAuraProjeto}
                  opcoes={[
                    { id: 'nebulosa-suave', label: 'Nebulosa Suave' },
                    { id: 'aneis-orbitais', label: 'Anéis Orbitais' },
                    { id: 'aurora-dupla', label: 'Aurora Dupla' },
                    { id: 'pulso-estelar', label: 'Pulso Estelar' },
                    { id: 'nenhuma', label: 'Nenhuma' },
                  ]}
                  aoSelecionar={v => aoAlterar({ estiloAuraProjeto: v })}
                />
                <GrupoOpcoes
                  titulo="Fundo do Espaço"
                  valor={config.fundoEspaco}
                  opcoes={[
                    { id: 'estelar', label: 'Estelar' },
                    { id: 'nebulosa', label: 'Nebulosa' },
                    { id: 'pontos', label: 'Pontos' },
                    { id: 'grade', label: 'Grade' },
                    { id: 'liso', label: 'Liso' },
                  ]}
                  aoSelecionar={v => aoAlterar({ fundoEspaco: v })}
                />
                <GrupoOpcoes
                  titulo="Visualização do Swarm na Torre"
                  valor={config.modoSwarmTorre}
                  opcoes={[
                    { id: 'satelites', label: 'Satélites Orbitais' },
                    { id: 'colmeia', label: 'Colmeia no Card' },
                    { id: 'arvore', label: 'Árvore Ramificada' },
                    { id: 'cluster', label: 'Zona / Enclave' },
                    { id: 'faixa-viva', label: 'Painel HUD' },
                    { id: 'oculto', label: 'Só Badge' },
                  ]}
                  aoSelecionar={v => aoAlterar({ modoSwarmTorre: v })}
                />
                <GrupoOpcoes
                  titulo="Subagentes na Torre"
                  valor={config.filtroSubagentesTorre}
                  opcoes={[
                    { id: 'ativos', label: 'Só ativos (RUNNING)' },
                    { id: 'recentes-5m', label: 'Recentes (5 min)' },
                    { id: 'ultimas-2h', label: 'Últimas 2h' },
                  ]}
                  aoSelecionar={v => aoAlterar({ filtroSubagentesTorre: v })}
                />
                <GrupoOpcoes
                  titulo="Organização dos Nós"
                  valor={config.layoutHub}
                  opcoes={[
                    { id: 'hub-lateral', label: 'Hub Lateral' },
                    { id: 'arco-organico', label: 'Arco Orgânico' },
                    { id: 'orbital', label: 'Orbital' },
                    { id: 'grade', label: 'Grade Organizada' },
                  ]}
                  aoSelecionar={v => aoAlterar({ layoutHub: v })}
                />
                <GrupoOpcoes
                  titulo="Cards no Espaço"
                  valor={config.modoCardHub}
                  opcoes={[
                    { id: 'hover-expand', label: 'Expandir no hover' },
                    { id: 'detalhado', label: 'Sempre detalhado' },
                    { id: 'compacto', label: 'Sempre limpo' },
                  ]}
                  aoSelecionar={v => aoAlterar({ modoCardHub: v })}
                />
                <GrupoOpcoes
                  titulo="Espaçamento entre Nós"
                  valor={config.espacamentoHub}
                  opcoes={[
                    { id: 'compacto', label: 'Compacto' },
                    { id: 'normal', label: 'Normal' },
                    { id: 'amplo', label: 'Amplo' },
                  ]}
                  aoSelecionar={v => aoAlterar({ espacamentoHub: v })}
                />
              </section>

              <section className="space-y-3 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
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
                <ToggleOpcao
                  titulo="Exibir Radar / Minimapa no canto direito"
                  descricao="Permite enxergar toda a constelação e navegar clicando."
                  ativo={config.mostrarMinimapa}
                  aoAlternar={v => aoAlterar({ mostrarMinimapa: v })}
                />
                <ToggleOpcao
                  titulo="Abrir Inspetor automaticamente ao entrar na Torre"
                  descricao="Desligado deixa o espaço livre até você clicar em um agente."
                  ativo={config.inspetorInicial}
                  aoAlternar={v => aoAlterar({ inspetorInicial: v })}
                />
              </section>

              <section className="space-y-3 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                  Grafo de Conhecimento (Obsidian)
                </h3>
                <GrupoOpcoes
                  titulo="Estilo do Grafo Flutuante"
                  valor={config.estiloGrafoTorre}
                  opcoes={[
                    { id: 'constelacao', label: 'Constelação' },
                    { id: 'nebulosa', label: 'Nebulosa' },
                    { id: 'blueprint', label: 'Blueprint' },
                    { id: 'orbital', label: 'Orbital' },
                    { id: 'oculto', label: 'Oculto' },
                  ]}
                  aoSelecionar={v => aoAlterar({ estiloGrafoTorre: v })}
                />
                <GrupoOpcoes
                  titulo="Intensidade na Torre"
                  valor={config.opacidadeGrafoTorre}
                  opcoes={[
                    { id: 'sutil', label: 'Sutil' },
                    { id: 'equilibrado', label: 'Equilibrado' },
                    { id: 'destaque', label: 'Destaque' },
                  ]}
                  aoSelecionar={v => aoAlterar({ opacidadeGrafoTorre: v })}
                />
                <ToggleOpcao
                  titulo="Nós do grafo clicáveis"
                  descricao="Permite clicar nas notas flutuantes atrás dos projetos para abrir direto em pop-up."
                  ativo={config.grafoTorreInterativo}
                  aoAlternar={v => aoAlterar({ grafoTorreInterativo: v })}
                />
              </section>
            </>
          )}

          {aba === 'presets' && (
            <>
              <section className="space-y-2.5 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                  Perfis Prontos (1 Clique)
                </h3>
                <div className="space-y-2">
                  {PRESETS_UI.map(preset => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        aoAlterar(preset.parcial);
                        aoNotificar?.(`Preset "${preset.nome}" aplicado`);
                      }}
                      className="vitral-focus w-full text-left p-3 rounded-xl border border-v-subtle bg-v-card hover:border-v-accent-dim space-y-1 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-v-accent">{preset.nome}</span>
                        <span className="font-mono-vitral text-[11px] text-v-dim">Aplicar →</span>
                      </div>
                      <p className="text-[11px] text-v-muted">{preset.descricao}</p>
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5 p-3.5 rounded-2xl border border-v-subtle bg-v-surface/75">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-serif-vitral text-xs text-v-accent uppercase tracking-wider">
                    Exportar / Importar JSON
                  </h3>
                  <button
                    type="button"
                    onClick={copiarJson}
                    className="vitral-focus px-2.5 py-1 rounded-full border border-v-accent-dim bg-v-elev text-xs text-v-accent"
                  >
                    Copiar JSON atual
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={jsonImport}
                  onChange={e => setJsonImport(e.target.value)}
                  placeholder="Cole aqui o JSON de configuração de UI para aplicar..."
                  className="vitral-focus w-full bg-v-bg border border-v-border rounded-xl p-2.5 font-mono-vitral text-[11px] text-v-ivory"
                />
                {erroImport && <div className="text-[11px] text-v-err">{erroImport}</div>}
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!jsonImport.trim()}
                    onClick={aplicarJsonImportado}
                    className="vitral-focus px-3 py-1.5 rounded-full border border-v-accent-dim bg-v-card hover:bg-v-elev text-xs text-v-ivory disabled:opacity-50"
                  >
                    Aplicar JSON
                  </button>
                </div>
              </section>
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-v-subtle bg-v-card/70 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={aoRestaurar}
            className="vitral-focus px-3 py-1.5 rounded-full border border-v-border hover:border-v-accent-dim text-xs text-v-muted"
          >
            Restaurar padrão
          </button>
          <span className="text-[11px] font-mono-vitral text-v-ok">Salvo automaticamente</span>
        </div>
      </aside>
    </>
  );
}
