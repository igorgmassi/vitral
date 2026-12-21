import type { IncomingMessage } from 'node:http';
import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';
import {
  compararTokensSeguro,
  obterArquivoAuthGlobal,
  obterOuCriarTokenDispositivo,
  rotacionarTokenDispositivo,
  type ConfigAuthDispositivo,
} from '@vitral/core';

export { obterOuCriarTokenDispositivo, rotacionarTokenDispositivo, type ConfigAuthDispositivo };

export function ehIpTailscale(ip: string): boolean {
  const bruto = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const limpo = bruto.startsWith('::ffff:') ? bruto.slice(7) : bruto;
  const partes = limpo.split('.');
  if (partes.length !== 4) return false;
  const octetos: number[] = [];
  for (const p of partes) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(p)) return false;
    const n = Number(p);
    if (n < 0 || n > 255) return false;
    octetos.push(n);
  }
  return octetos[0] === 100 && octetos[1] >= 64 && octetos[1] <= 127;
}

export function detectarIpTailscale(
  interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(),
): string | null {
  for (const lista of Object.values(interfaces)) {
    if (!lista) continue;
    for (const info of lista) {
      if (info.internal) continue;
      const ehIpv4 = String(info.family) === 'IPv4' || (info.family as unknown) === 4;
      if (ehIpv4 && ehIpTailscale(info.address)) {
        return info.address;
      }
    }
  }
  return null;
}

function extrairHostnameHeader(valor: string): string {
  const primeiro = valor.split(',')[0]?.trim() ?? '';
  if (!primeiro) return '';
  try {
    return new URL(`http://${primeiro}`).hostname;
  } catch {
    return '';
  }
}

export function ehOrigemTailscale(origem: string, portaPermitida?: number): boolean {
  try {
    const u = new URL(origem);
    if (u.protocol === 'https:' && u.hostname.toLowerCase().endsWith('.ts.net')) {
      return true;
    }
    if (ehIpTailscale(u.hostname)) {
      if (portaPermitida !== undefined) {
        const portaUrl = u.port ? Number(u.port) : 80;
        return u.protocol === 'http:' && portaUrl === portaPermitida;
      }
      return u.protocol === 'http:' || u.protocol === 'https:';
    }
    return false;
  } catch {
    return false;
  }
}

export function ehRequisicaoRemota(req: IncomingMessage): boolean {
  const origem = String(req.headers.origin ?? '').trim();
  if (origem && ehOrigemTailscale(origem)) return true;

  const tsUser = String(req.headers['tailscale-user-login'] ?? '').trim();
  if (tsUser) return true;

  const fwdHostRaw = String(req.headers['x-forwarded-host'] ?? '').trim();
  if (fwdHostRaw.toLowerCase().includes('.ts.net')) return true;
  const fwdHostname = extrairHostnameHeader(fwdHostRaw);
  if (fwdHostname && ehIpTailscale(fwdHostname)) return true;

  const hostRaw = String(req.headers.host ?? '').trim();
  if (hostRaw.toLowerCase().includes('.ts.net')) return true;
  const hostHostname = extrairHostnameHeader(hostRaw);
  if (hostHostname && ehIpTailscale(hostHostname)) return true;

  const remoteAddress = req.socket?.remoteAddress ?? '';
  if (remoteAddress && ehIpTailscale(remoteAddress)) return true;

  const localAddress = req.socket?.localAddress ?? '';
  if (localAddress && ehIpTailscale(localAddress)) return true;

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
