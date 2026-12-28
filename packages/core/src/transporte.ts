import { createHash } from 'node:crypto';
import { existsSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { obterCaminhosProjeto } from './paths.js';
import { agoraIso, anexarLinha, garantirPasta, gravarJson, lerJson, sanitizarTexto } from './store.js';
import type { EnvelopeTransporte, ModoTransporte } from './types.js';

export function detectarTransporte(forcar?: ModoTransporte | 'auto'): ModoTransporte {
  if (forcar && forcar !== 'auto') return forcar;
  if (process.env.ANTIGRAVITY_LS_ADDRESS?.trim() && process.env.ANTIGRAVITY_CSRF_TOKEN?.trim()) {
    return 'antigravity';
  }
  if (process.env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS || process.env.CLAUDECODE) {
    return 'claude-teams';
  }
  return 'fs-watch';
}

export function enfileirarEventoTransporte(
  slug: string,
  entrada: {
    de?: string;
    para: string;
    assunto: string;
    corpo?: string;
    tipo?: string;
    conversationId?: string;
    modo?: ModoTransporte | 'auto';
    metadados?: Record<string, unknown>;
  },
): { transporte: ModoTransporte; envelope: EnvelopeTransporte; caminho: string } {
  const caminhos = obterCaminhosProjeto(slug);
  const modo = detectarTransporte(entrada.modo);
  const ts = agoraIso();
  const assuntoLimpo = sanitizarTexto(entrada.assunto, 200);
  const corpoLimpo = sanitizarTexto(entrada.corpo ?? '', 4000);
  const hash = createHash('sha256').update(`${ts}|${entrada.para}|${assuntoLimpo}`).digest('hex').slice(0, 8);
  const id = `ENV-${ts.slice(0, 10).replace(/-/g, '')}-${hash}`;

  const inboxDir = join(caminhos.raizEstado, 'inbox', entrada.para);
  garantirPasta(inboxDir);

  const envelope: EnvelopeTransporte = {
    id,
    transporte: modo,
    de: entrada.de ?? 'orquestrador',
    para: entrada.para,
    tipo: entrada.tipo ?? 'COORDENACAO',
    assunto: assuntoLimpo,
    corpo: corpoLimpo,
    ...(entrada.conversationId ? { conversationId: entrada.conversationId } : {}),
    ...(entrada.metadados ? { metadados: entrada.metadados } : {}),
    criadoEm: ts,
    lido: false,
  };

  const caminhoEnvelope = join(inboxDir, `${id}.json`);
  gravarJson(caminhoEnvelope, envelope);

  if (modo === 'claude-teams') {
    const pendPath = join(inboxDir, 'pendente.json');
    const atual = lerJson<{ pendentes: EnvelopeTransporte[] }>(pendPath, { pendentes: [] });
    atual.pendentes.push(envelope);
    gravarJson(pendPath, atual);
  }

  anexarLinha(
    join(caminhos.raizEstado, 'eventos.jsonl'),
    JSON.stringify({
      id,
      transporte: modo,
      de: envelope.de,
      para: envelope.para,
      tipo: envelope.tipo,
      assunto: envelope.assunto,
      ...(envelope.metadados ? { metadados: envelope.metadados } : {}),
      criadoEm: ts,
    }),
  );

  return { transporte: modo, envelope, caminho: caminhoEnvelope };
}

export function lerInboxTransporte(slug: string, destinoId: string, limpar = false): EnvelopeTransporte[] {
  const caminhos = obterCaminhosProjeto(slug);
  const inboxDir = join(caminhos.raizEstado, 'inbox', destinoId);
  if (!existsSync(inboxDir)) return [];

  const arquivos = readdirSync(inboxDir)
    .filter(n => n.startsWith('ENV-') && n.endsWith('.json'))
    .sort();
  const itens = arquivos.map(n => lerJson<EnvelopeTransporte | null>(join(inboxDir, n), null)).filter(
    (x): x is EnvelopeTransporte => Boolean(x),
  );

  if (limpar) {
    for (const arq of arquivos) {
      try {
        unlinkSync(join(inboxDir, arq));
      } catch {
      }
    }
    const pendPath = join(inboxDir, 'pendente.json');
    if (existsSync(pendPath)) {
      gravarJson(pendPath, { pendentes: [] });
    }
  }
  return itens;
}
