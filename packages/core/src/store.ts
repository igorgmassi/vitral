import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';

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

const SAB_ESPERA = new Int32Array(new SharedArrayBuffer(4));

function esperarSync(ms: number): void {
  Atomics.wait(SAB_ESPERA, 0, 0, ms);
}

export function comLockArquivoSync<T>(caminhoAlvo: string, fn: () => T, timeoutMs = 8000): T {
  const pasta = dirname(caminhoAlvo);
  garantirPasta(pasta);
  const lockPath = join(pasta, `.${basename(caminhoAlvo)}.lock`);
  const inicio = Date.now();
  let atraso = 15;
  let adquirido = false;

  while (!adquirido) {
    try {
      const fd = openSync(lockPath, 'wx');
      try {
        writeFileSync(fd, `${process.pid}:${Date.now()}\n`, 'utf8');
      } finally {
        closeSync(fd);
      }
      adquirido = true;
    } catch (erro) {
      const cod = (erro as NodeJS.ErrnoException)?.code;
      if (cod !== 'EEXIST') throw erro;
      try {
        const st = statSync(lockPath);
        if (Date.now() - st.mtimeMs > 10_000) {
          unlinkSync(lockPath);
          continue;
        }
      } catch {
        // lock foi removido concorrentemente
      }
      if (Date.now() - inicio >= timeoutMs) {
        throw new Error(`Timeout aguardando lock de arquivo: ${lockPath}`);
      }
      esperarSync(atraso);
      atraso = Math.min(Math.round(atraso * 1.5), 150);
    }
  }

  try {
    return fn();
  } finally {
    try {
      unlinkSync(lockPath);
    } catch {
      // ignora remocao concorrente
    }
  }
}

export function escreverAtomicoUtf8(caminho: string, conteudo: string): void {
  const pasta = dirname(caminho);
  garantirPasta(pasta);
  const tmpPath = join(pasta, `.tmp-${basename(caminho)}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`);
  try {
    writeFileSync(tmpPath, conteudo, 'utf8');
    renameSync(tmpPath, caminho);
  } catch (erro) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      // ignora limpeza
    }
    throw erro;
  }
}

export function gravarJson(caminho: string, dados: unknown): void {
  const conteudo = `${JSON.stringify(dados, null, 2)}\n`;
  comLockArquivoSync(caminho, () => {
    escreverAtomicoUtf8(caminho, conteudo);
  });
}

export function lerTexto(caminho: string, padrao = ''): string {
  if (!existsSync(caminho)) return padrao;
  return readFileSync(caminho, 'utf8');
}

export function gravarTexto(caminho: string, conteudo: string): void {
  const normalizado = conteudo.replace(/\r\n/g, '\n');
  comLockArquivoSync(caminho, () => {
    escreverAtomicoUtf8(caminho, normalizado);
  });
}

export function anexarLinha(caminho: string, linha: string): void {
  comLockArquivoSync(caminho, () => {
    const atual = lerTexto(caminho, '');
    const prefixo = atual && !atual.endsWith('\n') ? '\n' : '';
    const proxima = `${atual}${prefixo}${linha.replace(/\r\n/g, '\n')}\n`;
    escreverAtomicoUtf8(caminho, proxima);
  });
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
