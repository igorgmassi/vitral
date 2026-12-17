import { generateKeyPairSync } from 'node:crypto';
import { chmodSync, existsSync } from 'node:fs';
import { gravarJson, lerJson, obterArquivoNotificacoesGlobal, sanitizarTexto } from '@vitral/core';

export interface SubscricaoPush {
  endpoint: string;
  keys?: Record<string, string>;
  criadoEm: string;
}

export interface ConfigNotificacoesPush {
  habilitado: boolean;
  webhookNtfyUrl?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  subscriptions: SubscricaoPush[];
}

export interface ConfigPushPublica {
  habilitado: boolean;
  ntfyConfigurado: boolean;
  ntfyUrlMascarada: string;
  telegramConfigurado: boolean;
  vapidPublicKey: string;
  totalInscritos: number;
}

function gerarParVapidLocal(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwkPub = publicKey.export({ format: 'jwk' }) as { x?: string; y?: string };
  const jwkPriv = privateKey.export({ format: 'jwk' }) as { d?: string };
  const x = Buffer.from(jwkPub.x || '', 'base64url');
  const y = Buffer.from(jwkPub.y || '', 'base64url');
  const uncompressed = Buffer.concat([Buffer.from([0x04]), x, y]).toString('base64url');
  return {
    publicKey: uncompressed,
    privateKey: jwkPriv.d || '',
  };
}

export function lerConfigPushCompleta(caminho = obterArquivoNotificacoesGlobal()): ConfigNotificacoesPush {
  const existente = existsSync(caminho) ? lerJson<Partial<ConfigNotificacoesPush>>(caminho, {}) : {};
  let precisaGravar = false;
  let vapidPublicKey = existente.vapidPublicKey || '';
  let vapidPrivateKey = existente.vapidPrivateKey || '';

  if (!vapidPublicKey || !vapidPrivateKey) {
    const par = gerarParVapidLocal();
    vapidPublicKey = par.publicKey;
    vapidPrivateKey = par.privateKey;
    precisaGravar = true;
  }

  const completo: ConfigNotificacoesPush = {
    habilitado: existente.habilitado !== false,
    ...(existente.webhookNtfyUrl ? { webhookNtfyUrl: existente.webhookNtfyUrl } : {}),
    ...(existente.telegramBotToken ? { telegramBotToken: existente.telegramBotToken } : {}),
    ...(existente.telegramChatId ? { telegramChatId: existente.telegramChatId } : {}),
    vapidPublicKey,
    vapidPrivateKey,
    subscriptions: Array.isArray(existente.subscriptions) ? existente.subscriptions : [],
  };

  if (precisaGravar) {
    gravarJson(caminho, completo);
    try {
      if (process.platform !== 'win32') chmodSync(caminho, 0o600);
    } catch {
    }
  }
  return completo;
}

export function obterConfigPushPublica(caminho = obterArquivoNotificacoesGlobal()): ConfigPushPublica {
  const cfg = lerConfigPushCompleta(caminho);
  const ntfy = cfg.webhookNtfyUrl || '';
  let ntfyUrlMascarada = '';
  if (ntfy) {
    try {
      const u = new URL(ntfy);
      ntfyUrlMascarada = `${u.origin}/***`;
    } catch {
      ntfyUrlMascarada = '***';
    }
  }
  return {
    habilitado: cfg.habilitado,
    ntfyConfigurado: Boolean(cfg.webhookNtfyUrl),
    ntfyUrlMascarada,
    telegramConfigurado: Boolean(cfg.telegramBotToken && cfg.telegramChatId),
    vapidPublicKey: cfg.vapidPublicKey || '',
    totalInscritos: cfg.subscriptions.length,
  };
}

export function salvarConfigPush(
  parcial: {
    habilitado?: boolean;
    webhookNtfyUrl?: string;
    telegramBotToken?: string;
    telegramChatId?: string;
  },
  caminho = obterArquivoNotificacoesGlobal(),
): ConfigPushPublica {
  const atual = lerConfigPushCompleta(caminho);
  const prox: ConfigNotificacoesPush = {
    ...atual,
    ...(typeof parcial.habilitado === 'boolean' ? { habilitado: parcial.habilitado } : {}),
  };

  if (parcial.webhookNtfyUrl !== undefined) {
    const v = parcial.webhookNtfyUrl.trim();
    if (v) prox.webhookNtfyUrl = v;
    else delete prox.webhookNtfyUrl;
  }
  if (parcial.telegramBotToken !== undefined) {
    const v = parcial.telegramBotToken.trim();
    if (v) prox.telegramBotToken = v;
    else delete prox.telegramBotToken;
  }
  if (parcial.telegramChatId !== undefined) {
    const v = parcial.telegramChatId.trim();
    if (v) prox.telegramChatId = v;
    else delete prox.telegramChatId;
  }

  gravarJson(caminho, prox);
  try {
    if (process.platform !== 'win32') chmodSync(caminho, 0o600);
  } catch {
  }
  return obterConfigPushPublica(caminho);
}

export function registrarSubscricaoPush(
  sub: { endpoint: string; keys?: Record<string, string> },
  caminho = obterArquivoNotificacoesGlobal(),
): ConfigPushPublica {
  const endpoint = sub.endpoint.trim();
  if (!endpoint) throw new Error('Endpoint Push inválido.');
  const atual = lerConfigPushCompleta(caminho);
  const filtradas = atual.subscriptions.filter(s => s.endpoint !== endpoint);
  filtradas.push({
    endpoint,
    ...(sub.keys ? { keys: sub.keys } : {}),
    criadoEm: new Date().toISOString(),
  });
  atual.subscriptions = filtradas.slice(-20);
  gravarJson(caminho, atual);
  return obterConfigPushPublica(caminho);
}

export async function enviarAlertaPush(
  titulo: string,
  corpo: string,
  meta?: { projeto?: string; tipo?: string; refId?: string },
  caminho = obterArquivoNotificacoesGlobal(),
): Promise<{ enviados: string[] }> {
  const cfg = lerConfigPushCompleta(caminho);
  if (!cfg.habilitado) return { enviados: [] };

  const tituloLimpo = sanitizarTexto(titulo, 120);
  const corpoLimpo = sanitizarTexto(corpo, 360);
  const prefixo = meta?.projeto ? `[${meta.projeto}] ` : '';
  const enviados: string[] = [];

  if (cfg.webhookNtfyUrl) {
    try {
      const resp = await fetch(cfg.webhookNtfyUrl, {
        method: 'POST',
        headers: {
          Title: `${prefixo}${tituloLimpo}`,
          Priority: 'high',
          Tags: meta?.tipo || 'vitral',
        },
        body: corpoLimpo,
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) enviados.push('ntfy');
    } catch {
    }
  }

  if (cfg.telegramBotToken && cfg.telegramChatId) {
    try {
      const texto = `${prefixo}*${tituloLimpo}*\n${corpoLimpo}`;
      const resp = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: cfg.telegramChatId,
          text: texto,
          parse_mode: 'Markdown',
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) enviados.push('telegram');
    } catch {
    }
  }

  return { enviados };
}
