import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync } from 'node:fs';
import { obterArquivoAuthGlobal } from './paths.js';
import { gravarJson, lerJson } from './store.js';

export interface ConfigAuthDispositivo {
  tokenDispositivo: string;
  criadoEm: string;
  atualizadoEm?: string;
}

export function obterOuCriarTokenDispositivo(caminhoAuth = obterArquivoAuthGlobal()): ConfigAuthDispositivo {
  if (existsSync(caminhoAuth)) {
    const atual = lerJson<Partial<ConfigAuthDispositivo>>(caminhoAuth, {});
    if (typeof atual.tokenDispositivo === 'string' && atual.tokenDispositivo.trim().length >= 16) {
      return {
        tokenDispositivo: atual.tokenDispositivo.trim(),
        criadoEm: atual.criadoEm || new Date().toISOString(),
        ...(atual.atualizadoEm ? { atualizadoEm: atual.atualizadoEm } : {}),
      };
    }
  }
  const novo: ConfigAuthDispositivo = {
    tokenDispositivo: randomBytes(24).toString('base64url'),
    criadoEm: new Date().toISOString(),
  };
  gravarJson(caminhoAuth, novo);
  try {
    if (process.platform !== 'win32') chmodSync(caminhoAuth, 0o600);
  } catch {
  }
  return novo;
}

export function rotacionarTokenDispositivo(caminhoAuth = obterArquivoAuthGlobal()): ConfigAuthDispositivo {
  const atual = existsSync(caminhoAuth) ? lerJson<Partial<ConfigAuthDispositivo>>(caminhoAuth, {}) : {};
  const novo: ConfigAuthDispositivo = {
    tokenDispositivo: randomBytes(24).toString('base64url'),
    criadoEm: atual.criadoEm || new Date().toISOString(),
    atualizadoEm: new Date().toISOString(),
  };
  gravarJson(caminhoAuth, novo);
  try {
    if (process.platform !== 'win32') chmodSync(caminhoAuth, 0o600);
  } catch {
  }
  return novo;
}

export function compararTokensSeguro(recebido: string, esperado: string): boolean {
  const a = Buffer.from(recebido.trim(), 'utf8');
  const b = Buffer.from(esperado.trim(), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
