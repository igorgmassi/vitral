import { useEffect, useState } from 'react';
import {
  buscarConfigPushApi,
  buscarStatusAuthApi,
  obterTokenDispositivoLocal,
  registrarSubscricaoPushApi,
  salvarConfigPushApi,
  salvarTokenDispositivoLocal,
  testarPushApi,
  verificarTokenDispositivoApi,
} from '../api';
import type { ConfigPushPublica } from '../types';

interface Props {
  aberto: boolean;
  aoFechar: () => void;
  aoNotificar: (msg: string) => void;
}

function base64UrlParaUint8Array(base64Url: string): Uint8Array {
  const pad = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    arr[i] = raw.charCodeAt(i);
  }
  return arr;
}

export function AcessoRemotoModal({ aberto, aoFechar, aoNotificar }: Props) {
  const [statusAuth, setStatusAuth] = useState<{
    remoto: boolean;
    autenticado: boolean;
    tailscaleServeCmd: string;
  } | null>(null);
  const [tokenInput, setTokenInput] = useState(() => obterTokenDispositivoLocal());
  const [pushCfg, setPushCfg] = useState<ConfigPushPublica | null>(null);
  const [habilitado, setHabilitado] = useState(true);
  const [ntfyUrl, setNtfyUrl] = useState('');
  const [tgToken, setTgToken] = useState('');
  const [tgChatId, setTgChatId] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setTokenInput(obterTokenDispositivoLocal());
    buscarStatusAuthApi().then(setStatusAuth).catch(() => {});
    buscarConfigPushApi()
      .then(cfg => {
        setPushCfg(cfg);
        setHabilitado(cfg.habilitado);
      })
      .catch(() => {});
  }, [aberto]);

  if (!aberto) return null;

  async function validarESalvarToken() {
    salvarTokenDispositivoLocal(tokenInput);
    try {
      const res = await verificarTokenDispositivoApi();
      setStatusAuth(prev => (prev ? { ...prev, remoto: res.remoto, autenticado: res.autenticado } : prev));
      aoNotificar(
        res.autenticado
          ? 'Token de dispositivo validado com sucesso'
          : 'Token inválido para acesso remoto',
      );
    } catch (e) {
      aoNotificar(`Falha ao validar token: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function salvarCanaisPush() {
    setSalvando(true);
    try {
      const res = await salvarConfigPushApi({
        habilitado,
        ...(ntfyUrl.trim() ? { webhookNtfyUrl: ntfyUrl.trim() } : {}),
        ...(tgToken.trim() ? { telegramBotToken: tgToken.trim() } : {}),
        ...(tgChatId.trim() ? { telegramChatId: tgChatId.trim() } : {}),
      });
      setPushCfg(res.config);
      setNtfyUrl('');
      setTgToken('');
      setTgChatId('');
      aoNotificar('Configuração de notificações salva');
    } catch (e) {
      aoNotificar(`Erro ao salvar Push: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSalvando(false);
    }
  }

  async function ativarWebPushNesteDispositivo() {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      aoNotificar('Este navegador não suporta notificações Push PWA');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        aoNotificar('Permissão de notificação recusada no navegador');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      if ('pushManager' in reg && pushCfg?.vapidPublicKey) {
        try {
          const existing = await reg.pushManager.getSubscription();
          const sub =
            existing ??
            (await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: base64UrlParaUint8Array(pushCfg.vapidPublicKey) as BufferSource,
            }));
          const json = sub.toJSON();
          if (json.endpoint) {
            const res = await registrarSubscricaoPushApi({
              endpoint: json.endpoint,
              keys: json.keys as Record<string, string> | undefined,
            });
            setPushCfg(res.config);
          }
        } catch {
        }
      }
      aoNotificar('PWA Push habilitado neste dispositivo');
    } catch (e) {
      aoNotificar(`Erro ao ativar Push PWA: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function dispararTeste() {
    try {
      const res = await testarPushApi();
      const canais = res.enviados.length > 0 ? res.enviados.join(', ') : 'nenhum webhook externo configurado';
      aoNotificar(`Teste executado (${canais})`);
    } catch (e) {
      aoNotificar(`Erro no teste: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Acesso Remoto e PWA Push"
      onClick={aoFechar}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="v-fade-slide w-full max-w-xl rounded-xl border border-v-accent-dim bg-v-surface shadow-2xl overflow-hidden text-xs"
      >
        <div className="px-5 py-3.5 border-b border-v-subtle bg-v-card flex items-center justify-between">
          <div>
            <h2 className="font-serif-vitral text-base text-v-accent">Acesso Remoto &amp; Push (PWA)</h2>
            <p className="text-[11px] text-v-dim">
              Exposição segura via Tailscale Serve HTTPS + token de dispositivo e alertas mobile de APR.
            </p>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="vitral-focus px-2.5 py-1 rounded border border-v-border text-v-muted hover:text-v-ivory"
          >
            Fechar
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto vitral-scroll">
          <div className="p-3 rounded-lg border border-v-subtle bg-v-card space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-v-ivory">Estado da Conexão</span>
              <span
                className={`font-mono-vitral text-[11px] px-2 py-0.5 rounded border ${
                  statusAuth?.autenticado
                    ? 'border-v-ok/50 bg-v-ok/15 text-v-ok'
                    : 'border-v-crimson bg-v-blood/60 text-v-err'
                }`}
              >
                {statusAuth?.remoto
                  ? statusAuth.autenticado
                    ? 'Remoto (Autenticado)'
                    : 'Remoto (Requer Token)'
                  : 'Localhost (Confiável)'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 bg-v-bg border border-v-border rounded px-2.5 py-1.5">
              <code className="font-mono-vitral text-[11px] text-v-accent truncate">
                {statusAuth?.tailscaleServeCmd || 'tailscale serve --bg http://127.0.0.1:5200'}
              </code>
              <button
                type="button"
                onClick={() => {
                  const cmd = statusAuth?.tailscaleServeCmd || 'tailscale serve --bg http://127.0.0.1:5200';
                  navigator.clipboard?.writeText(cmd).catch(() => {});
                  aoNotificar('Comando Tailscale Serve copiado');
                }}
                className="vitral-focus px-2 py-0.5 rounded border border-v-accent-dim bg-v-elev text-v-accent shrink-0"
              >
                Copiar
              </button>
            </div>
            <div className="space-y-1 pt-1">
              <label className="block text-[11px] text-v-muted">
                Token de Dispositivo (<code className="font-mono-vitral">vitral auth token</code>)
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={tokenInput}
                  onChange={e => setTokenInput(e.target.value)}
                  placeholder="Cole o token para autorizar mutações via Tailscale..."
                  className="vitral-focus flex-1 bg-v-bg border border-v-border rounded px-2.5 py-1.5 font-mono-vitral text-v-ivory"
                />
                <button
                  type="button"
                  onClick={validarESalvarToken}
                  className="vitral-focus px-3 py-1.5 rounded border border-v-accent-dim bg-v-elev text-v-accent shrink-0"
                >
                  Validar
                </button>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg border border-v-subtle bg-v-card space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-v-ivory">Alertas Mobile (APR &amp; Bloqueios)</span>
              <button
                type="button"
                onClick={() => setHabilitado(v => !v)}
                className={`vitral-focus font-mono-vitral text-[10px] px-2 py-0.5 rounded border ${
                  habilitado ? 'border-v-ok/60 bg-v-ok/15 text-v-ok' : 'border-v-border text-v-dim'
                }`}
              >
                {habilitado ? 'Ativo' : 'Pausado'}
              </button>
            </div>

            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded border border-v-border bg-v-surface text-v-muted">
                ntfy: {pushCfg?.ntfyConfigurado ? `configurado (${pushCfg.ntfyUrlMascarada})` : 'não'}
              </span>
              <span className="px-2 py-0.5 rounded border border-v-border bg-v-surface text-v-muted">
                Telegram: {pushCfg?.telegramConfigurado ? 'configurado' : 'não'}
              </span>
              <span className="px-2 py-0.5 rounded border border-v-border bg-v-surface text-v-muted">
                Inscritos PWA: {pushCfg?.totalInscritos ?? 0}
              </span>
            </div>

            <input
              type="url"
              value={ntfyUrl}
              onChange={e => setNtfyUrl(e.target.value)}
              placeholder="Webhook ntfy opcional (ex.: https://ntfy.sh/seu-topico)"
              className="vitral-focus w-full bg-v-bg border border-v-border rounded px-2.5 py-1.5 text-v-ivory"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                value={tgToken}
                onChange={e => setTgToken(e.target.value)}
                placeholder="Telegram Bot Token (opcional)"
                className="vitral-focus w-full bg-v-bg border border-v-border rounded px-2.5 py-1.5 text-v-ivory"
              />
              <input
                type="text"
                value={tgChatId}
                onChange={e => setTgChatId(e.target.value)}
                placeholder="Telegram Chat ID (opcional)"
                className="vitral-focus w-full bg-v-bg border border-v-border rounded px-2.5 py-1.5 text-v-ivory"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={ativarWebPushNesteDispositivo}
                  className="vitral-focus px-2.5 py-1.5 rounded border border-v-border bg-v-surface text-v-ivory hover:border-v-accent-dim"
                >
                  Ativar Push neste dispositivo (PWA)
                </button>
                <button
                  type="button"
                  onClick={dispararTeste}
                  className="vitral-focus px-2.5 py-1.5 rounded border border-v-border bg-v-surface text-v-muted hover:text-v-ivory"
                >
                  Enviar alerta de teste
                </button>
              </div>
              <button
                type="button"
                disabled={salvando}
                onClick={salvarCanaisPush}
                className="vitral-focus px-3 py-1.5 rounded border border-v-accent-dim bg-v-elev text-v-accent font-medium"
              >
                {salvando ? 'Salvando...' : 'Salvar canais'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
