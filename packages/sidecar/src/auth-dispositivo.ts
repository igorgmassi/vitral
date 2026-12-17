import type { IncomingMessage } from 'node:http';
import {
  compararTokensSeguro,
  obterArquivoAuthGlobal,
  obterOuCriarTokenDispositivo,
  rotacionarTokenDispositivo,
  type ConfigAuthDispositivo,
} from '@vitral/core';

export { obterOuCriarTokenDispositivo, rotacionarTokenDispositivo, type ConfigAuthDispositivo };

export function ehOrigemTailscale(origem: string): boolean {
  try {
    const u = new URL(origem);
    return u.protocol === 'https:' && u.hostname.toLowerCase().endsWith('.ts.net');
  } catch {
    return false;
  }
}

export function ehRequisicaoRemota(req: IncomingMessage): boolean {
  const origem = String(req.headers.origin ?? '').trim();
  if (origem && ehOrigemTailscale(origem)) return true;

  const tsUser = String(req.headers['tailscale-user-login'] ?? '').trim();
  if (tsUser) return true;

  const fwdHost = String(req.headers['x-forwarded-host'] ?? '').toLowerCase();
  if (fwdHost.includes('.ts.net')) return true;

  const host = String(req.headers.host ?? '').toLowerCase();
  if (host.includes('.ts.net')) return true;

  return false;
}

export function extrairTokenDispositivoReq(req: IncomingMessage, urlObj: URL): string {
  const headerToken = String(req.headers['x-vitral-device-token'] ?? '').trim();
  if (headerToken) return headerToken;
  const auth = String(req.headers.authorization ?? '').trim();
  if (/^bearer\s+/i.test(auth)) {
    return auth.replace(/^bearer\s+/i, '').trim();
  }
  const queryToken = String(urlObj.searchParams.get('deviceToken') ?? '').trim();
  return queryToken;
}

export function validarAcessoMutacaoRemota(
  req: IncomingMessage,
  urlObj: URL,
  caminhoAuth = obterArquivoAuthGlobal(),
): { remoto: boolean; autorizado: boolean } {
  const remoto = ehRequisicaoRemota(req);
  const esperado = obterOuCriarTokenDispositivo(caminhoAuth).tokenDispositivo;
  const recebido = extrairTokenDispositivoReq(req, urlObj);
  if (!remoto) {
    return { remoto: false, autorizado: true };
  }
  return {
    remoto: true,
    autorizado: compararTokensSeguro(recebido, esperado),
  };
}
