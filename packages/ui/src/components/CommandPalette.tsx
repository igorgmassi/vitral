import { useEffect, useMemo, useRef, useState } from 'react';
import { PRESETS_UI, type ConfigCustomizacao } from '../customizacao';
import type {
  EntradaIndiceProjeto,
  EstadoProjetoCompleto,
  FavoritoProjeto,
  VisaoAtiva,
} from '../types';

export interface VisaoItemPaleta {
  id: VisaoAtiva;
  label: string;
  shortcut: string;
}

interface ComandoPaleta {
  id: string;
  categoria: 'Visão' | 'Ação' | 'Ordem' | 'Agente' | 'Favorito' | 'Preset' | 'Projeto';
  titulo: string;
  subtitulo: string;
  atalho?: string;
  executar: () => void;
}

interface Props {
  aberto: boolean;
  visoes: VisaoItemPaleta[];
  estado: EstadoProjetoCompleto | null;
  projetos: EntradaIndiceProjeto[];
  projetoAtivoSlug: string | null;
  favoritos: FavoritoProjeto[];
  customizacao: ConfigCustomizacao;
  aoFechar: () => void;
  aoSelecionarVisao: (v: VisaoAtiva) => void;
  aoFocarNo: (noId: string) => void;
  aoAbrirOrdem: (ordemId: string) => void;
  aoAbrirFavorito: (fav: FavoritoProjeto) => void;
  aoSelecionarProjeto: (slug: string) => void;
  aoAbrirCustomizacao: () => void;
  aoAbrirPerfisEsforco?: () => void;
  aoAbrirAttach: () => void;
  aoAbrirFontes: () => void;
  aoAlterarCustomizacao: (parcial: Partial<ConfigCustomizacao>) => void;
}

export function CommandPalette({
  aberto,
  visoes,
  estado,
  projetos,
  projetoAtivoSlug,
  favoritos,
  customizacao,
  aoFechar,
  aoSelecionarVisao,
  aoFocarNo,
  aoAbrirOrdem,
  aoAbrirFavorito,
  aoSelecionarProjeto,
  aoAbrirCustomizacao,
  aoAbrirPerfisEsforco,
  aoAbrirAttach,
  aoAbrirFontes,
  aoAlterarCustomizacao,
}: Props) {
  const [query, setQuery] = useState('');
  const [indiceAtivo, setIndiceAtivo] = useState(0);
  const refsItens = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (aberto) {
      setQuery('');
      setIndiceAtivo(0);
    }
  }, [aberto]);

  const itens = useMemo<ComandoPaleta[]>(() => {
    const lista: ComandoPaleta[] = [];

    for (const v of visoes) {
      lista.push({
        id: `visao:${v.id}`,
        categoria: 'Visão',
        titulo: `Ir para ${v.label}`,
        subtitulo: 'Alternar aba principal',
        atalho: `[${v.shortcut}]`,
        executar: () => aoSelecionarVisao(v.id),
      });
    }

    lista.push(
      {
        id: 'acao:customizar',
        categoria: 'Ação',
        titulo: 'Abrir Studio de Customização',
        subtitulo: 'Temas, acento, abas, Hub e presets',
        atalho: ',',
        executar: aoAbrirCustomizacao,
      },
      {
        id: 'acao:zen',
        categoria: 'Ação',
        titulo: customizacao.modoZen ? 'Desativar Modo Foco / Zen' : 'Ativar Modo Foco / Zen',
        subtitulo: 'Oculta topo e dock para tela cheia',
        atalho: 'Z',
        executar: () => aoAlterarCustomizacao({ modoZen: !customizacao.modoZen }),
      },
      {
        id: 'acao:nav',
        categoria: 'Ação',
        titulo:
          customizacao.modoNavegacao === 'abas-topo'
            ? 'Mudar navegação para Rail Lateral'
            : 'Mudar navegação para Abas no Topo',
        subtitulo: 'Alterna disposição do menu',
        executar: () =>
          aoAlterarCustomizacao({
            modoNavegacao: customizacao.modoNavegacao === 'abas-topo' ? 'rail-lateral' : 'abas-topo',
          }),
      },
      {
        id: 'acao:anexar',
        categoria: 'Ação',
        titulo: 'Anexar novo projeto do disco',
        subtitulo: 'Registrar repositório ou pasta multi-repo',
        executar: aoAbrirAttach,
      },
      {
        id: 'acao:swarm-satelites',
        categoria: 'Ação',
        titulo: 'Torre Swarm: Satélites Orbitais',
        subtitulo: 'Workers orbitando ao redor do Time na Torre',
        executar: () => {
          aoAlterarCustomizacao({ modoSwarmTorre: 'satelites' });
          aoSelecionarVisao('torre');
        },
      },
      {
        id: 'acao:swarm-colmeia',
        categoria: 'Ação',
        titulo: 'Torre Swarm: Colmeia no Card',
        subtitulo: 'Mini-matriz de workers embutida no card do Time',
        executar: () => {
          aoAlterarCustomizacao({ modoSwarmTorre: 'colmeia' });
          aoSelecionarVisao('torre');
        },
      },
      {
        id: 'acao:swarm-arvore',
        categoria: 'Ação',
        titulo: 'Torre Swarm: Árvore Ramificada',
        subtitulo: 'Sub-cards em coluna com conectores ortogonais',
        executar: () => {
          aoAlterarCustomizacao({ modoSwarmTorre: 'arvore' });
          aoSelecionarVisao('torre');
        },
      },
      {
        id: 'acao:swarm-cluster',
        categoria: 'Ação',
        titulo: 'Torre Swarm: Zona / Enclave',
        subtitulo: 'Enclaves com objetivos, progresso e quadro vivo',
        executar: () => {
          aoAlterarCustomizacao({ modoSwarmTorre: 'cluster' });
          aoSelecionarVisao('torre');
        },
      },
      {
        id: 'acao:swarm-hud',
        categoria: 'Ação',
        titulo: 'Torre Swarm: Painel HUD Flutuante',
        subtitulo: 'Painel recolhível na base com trabalhadores e mensagens',
        executar: () => {
          aoAlterarCustomizacao({ modoSwarmTorre: 'faixa-viva' });
          aoSelecionarVisao('torre');
        },
      },
    );

    if (estado) {
      if (aoAbrirPerfisEsforco) {
        lista.push({
          id: 'acao:perfis-esforco',
          categoria: 'Ação',
          titulo: 'Perfis de Esforço & Modelos dos Agentes',
          subtitulo: 'Ajustar Low/Medium/High/XHigh em lote ou por agente',
          executar: aoAbrirPerfisEsforco,
        });
      }
      lista.push({
        id: 'acao:fontes',
        categoria: 'Ação',
        titulo: 'Configurar Fontes & Pastas Vinculadas',
        subtitulo: 'Federação, evidências e documentos',
        executar: aoAbrirFontes,
      });

      for (const no of estado.registro.nos) {
        lista.push({
          id: `no:${no.id}`,
          categoria: 'Agente',
          titulo: no.nome,
          subtitulo: `${no.tipo} · ${no.estado} · ${no.modelo}`,
          atalho: no.ordemAtual ?? undefined,
          executar: () => aoFocarNo(no.id),
        });
      }

      for (const ord of estado.ordens.slice(0, 25)) {
        lista.push({
          id: `ord:${ord.id}`,
          categoria: 'Ordem',
          titulo: `${ord.id} — ${ord.titulo}`,
          subtitulo: `${ord.status} · ${ord.timeId} · ${ord.branch}`,
          executar: () => aoAbrirOrdem(ord.id),
        });
      }

      for (const fav of favoritos) {
        lista.push({
          id: `fav:${fav.id}`,
          categoria: 'Favorito',
          titulo: `★ ${fav.titulo}`,
          subtitulo: fav.subtitulo || fav.tipo,
          executar: () => aoAbrirFavorito(fav),
        });
      }
    }

    for (const preset of PRESETS_UI) {
      lista.push({
        id: `preset:${preset.id}`,
        categoria: 'Preset',
        titulo: `Aplicar preset: ${preset.nome}`,
        subtitulo: preset.descricao,
        executar: () => aoAlterarCustomizacao(preset.parcial),
      });
    }

    for (const proj of projetos) {
      if (proj.slug === projetoAtivoSlug) continue;
      lista.push({
        id: `proj:${proj.slug}`,
        categoria: 'Projeto',
        titulo: `Trocar projeto: ${proj.nome}`,
        subtitulo: proj.repositorios.join(', ') || proj.slug,
        executar: () => aoSelecionarProjeto(proj.slug),
      });
    }

    return lista;
  }, [
    visoes,
    estado,
    projetos,
    projetoAtivoSlug,
    favoritos,
    customizacao.modoZen,
    customizacao.modoNavegacao,
    aoSelecionarVisao,
    aoAbrirCustomizacao,
    aoAbrirPerfisEsforco,
    aoAlterarCustomizacao,
    aoAbrirAttach,
    aoAbrirFontes,
    aoFocarNo,
    aoAbrirOrdem,
    aoAbrirFavorito,
    aoSelecionarProjeto,
  ]);

  const filtrados = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return itens.slice(0, 18);
    return itens
      .filter(
        it =>
          it.titulo.toLowerCase().includes(q) ||
          it.subtitulo.toLowerCase().includes(q) ||
          it.categoria.toLowerCase().includes(q),
      )
      .slice(0, 24);
  }, [itens, query]);

  useEffect(() => {
    setIndiceAtivo(0);
  }, [query]);

  useEffect(() => {
    refsItens.current[indiceAtivo]?.scrollIntoView({ block: 'nearest' });
  }, [indiceAtivo]);

  if (!aberto) return null;

  function executarItem(item: ComandoPaleta | undefined) {
    if (!item) return;
    aoFechar();
    item.executar();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos"
      onClick={aoFechar}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 pt-16 sm:pt-20 px-3"
    >
      <div
        onClick={e => e.stopPropagation()}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setIndiceAtivo(prev => (filtrados.length > 0 ? (prev + 1) % filtrados.length : 0));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setIndiceAtivo(prev =>
              filtrados.length > 0 ? (prev - 1 + filtrados.length) % filtrados.length : 0,
            );
          } else if (e.key === 'Enter') {
            e.preventDefault();
            executarItem(filtrados[indiceAtivo]);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            aoFechar();
          }
        }}
        className="v-fade-slide w-full max-w-xl rounded-lg border border-v-accent-dim bg-v-surface shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-v-subtle bg-v-card">
          <input
            autoFocus
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Buscar visão, ordem ORD, agente, favorito, tema ou ação..."
            className="w-full bg-transparent text-xs text-v-ivory focus:outline-none"
          />
          <button
            type="button"
            onClick={aoFechar}
            className="font-mono-vitral text-[11px] px-1.5 py-0.5 rounded bg-v-bg border border-v-border text-v-dim"
          >
            ESC
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto vitral-scroll p-2 space-y-1">
          {filtrados.map((item, idx) => {
            const selecionado = idx === indiceAtivo;
            return (
              <button
                key={item.id}
                ref={el => {
                  refsItens.current[idx] = el;
                }}
                type="button"
                onMouseEnter={() => setIndiceAtivo(idx)}
                onClick={() => executarItem(item)}
                className={`vitral-focus w-full text-left px-3 py-2 rounded border flex items-center justify-between gap-3 text-xs transition-colors ${
                  selecionado
                    ? 'bg-v-elev border-v-accent-dim text-v-ivory'
                    : 'bg-transparent border-transparent text-v-muted hover:bg-v-card'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-vitral text-[10px] uppercase px-1.5 py-0.5 rounded bg-v-bg border border-v-border text-v-accent shrink-0">
                    {item.categoria}
                  </span>
                  <div className="min-w-0">
                    <div className="font-medium text-v-ivory truncate">{item.titulo}</div>
                    <div className="text-[11px] text-v-dim truncate">{item.subtitulo}</div>
                  </div>
                </div>
                {item.atalho && (
                  <span className="font-mono-vitral text-[11px] text-v-dim shrink-0">
                    {item.atalho}
                  </span>
                )}
              </button>
            );
          })}

          {filtrados.length === 0 && (
            <div className="py-6 text-center text-xs text-v-dim">
              Nenhum comando encontrado para "{query}".
            </div>
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-v-subtle bg-v-card flex items-center justify-between text-[11px] text-v-dim">
          <span>↑/↓ navegar · Enter executar · Esc fechar</span>
          <span className="font-mono-vitral">{filtrados.length} item(ns)</span>
        </div>
      </div>
    </div>
  );
}
