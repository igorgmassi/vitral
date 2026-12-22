import type { FiltroSubagentesTorre } from './customizacao';
import type { SubagenteConversa } from './types';

const JANELA_5M_MS = 5 * 60_000;
const JANELA_2H_MS = 2 * 3_600_000;

export function filtrarSubagentesTorre(
  subagentes: SubagenteConversa[] | undefined,
  filtro: FiltroSubagentesTorre,
  agoraMs = Date.now(),
): SubagenteConversa[] {
  if (!subagentes || subagentes.length === 0) return [];
  return subagentes.filter(sub => {
    if (sub.estado === 'KILLED') return false;
    if (sub.estado === 'RUNNING') return true;
    if (filtro === 'ativos') return false;
    const ms = Date.parse(sub.ultimaAtividade);
    if (Number.isNaN(ms) || ms <= 0) return false;
    const idadeMs = Math.max(0, agoraMs - ms);
    if (filtro === 'recentes-5m') return idadeMs <= JANELA_5M_MS;
    return idadeMs <= JANELA_2H_MS;
  });
}

export function contarSubagentesFiltrados(
  subagentes: SubagenteConversa[] | undefined,
  filtro: FiltroSubagentesTorre,
  agoraMs = Date.now(),
): { ativos: number; total: number; lista: SubagenteConversa[] } {
  const lista = filtrarSubagentesTorre(subagentes, filtro, agoraMs);
  let ativos = 0;
  for (const s of lista) {
    if (s.estado === 'RUNNING') ativos += 1;
  }
  return { ativos, total: lista.length, lista };
}
