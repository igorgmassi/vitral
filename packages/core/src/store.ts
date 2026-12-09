import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const REGEX_SEGREDO = /(?:bearer\s+[a-z0-9._~+/-]+=*|password\s*[:=]\s*\S+|passwd\s*[:=]\s*\S+|secret\s*[:=]\s*\S+|api[_-]?key\s*[:=]\s*\S+|token\s*[:=]\s*\S+|authorization\s*[:=]\s*\S+)/gi;
const REGEX_EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const REGEX_CARTAO = /(?<!\d)(?:\d[ .-]?){15,16}\d(?!\d)/g;
const REGEX_CPF = /(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g;

export function agoraIso(): string {
  return new Date().toISOString();
}

export function horaCurta(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return 'agora';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function garantirPasta(caminho: string): void {
  if (!existsSync(caminho)) {
    mkdirSync(caminho, { recursive: true });
  }
}

export function lerJson<T>(caminho: string, padrao: T): T {
  if (!existsSync(caminho)) return padrao;
  try {
    const bruto = readFileSync(caminho, 'utf8');
    return JSON.parse(bruto) as T;
  } catch {
    return padrao;
  }
}

export function gravarJson(caminho: string, dados: unknown): void {
  garantirPasta(dirname(caminho));
  const conteudo = `${JSON.stringify(dados, null, 2)}\n`;
  writeFileSync(caminho, conteudo, 'utf8');
}

export function lerTexto(caminho: string, padrao = ''): string {
  if (!existsSync(caminho)) return padrao;
  return readFileSync(caminho, 'utf8');
}

export function gravarTexto(caminho: string, conteudo: string): void {
  garantirPasta(dirname(caminho));
  const normalizado = conteudo.replace(/\r\n/g, '\n');
  writeFileSync(caminho, normalizado, 'utf8');
}

export function anexarLinha(caminho: string, linha: string): void {
  garantirPasta(dirname(caminho));
  const atual = lerTexto(caminho, '');
  const prefixo = atual && !atual.endsWith('\n') ? '\n' : '';
  const proxima = `${atual}${prefixo}${linha.replace(/\r\n/g, '\n')}\n`;
  writeFileSync(caminho, proxima, 'utf8');
}

export function proximoIdSequencial(prefixo: string, idsExistentes: string[]): string {
  const regex = new RegExp(`^${prefixo}-(\\d+)$`);
  let maior = 0;
  for (const item of idsExistentes) {
    const m = regex.exec(item);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (n > maior) maior = n;
    }
  }
  return `${prefixo}-${String(maior + 1).padStart(4, '0')}`;
}

export function sanitizarTexto(texto: string, limite = 0): string {
  const bruto = String(texto ?? '').trim();
  if (!bruto) return '';
  let limpo = bruto
    .replace(REGEX_SEGREDO, '[SEGREDOS_OCULTOS]')
    .replace(REGEX_EMAIL, '[email]')
    .replace(REGEX_CARTAO, '[cartao]')
    .replace(REGEX_CPF, '[cpf]');
  if (limite > 0 && limpo.length > limite) {
    limpo = `${limpo.slice(0, limite - 1)}…`;
  }
  return limpo;
}
