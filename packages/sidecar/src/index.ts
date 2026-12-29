import { parseArgs } from 'node:util';
import { iniciarServidorSidecar } from './servidor.js';

export * from './servidor.js';
export * from './swarm-watcher.js';
export * from './claude-watcher.js';
export * from './subagentes.js';
export * from './evidencias.js';
export * from './auth-dispositivo.js';
export * from './notificacoes-push.js';
export * from './terminal-tmux.js';
export * from './comando-mobile.js';

const ehEntryPoint = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() ?? '');

if (ehEntryPoint) {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    strict: false,
    options: {
      porta: { type: 'string' },
      abrir: { type: 'boolean' },
      tailscale: { type: 'boolean' },
    },
  });
  const porta = values.porta ? Number.parseInt(String(values.porta), 10) : undefined;
  const bindTailscale = Boolean(values.tailscale) || process.env.VITRAL_BIND_TAILSCALE === '1';
  iniciarServidorSidecar({
    porta,
    abrirNavegador: Boolean(values.abrir),
    permitirFallbackPorta: !values.abrir,
    bindTailscale,
  })
    .then(inst => {
      if (inst.jaEmExecucao) {
        console.log(`Vitral 3.0 já está ativo em ${inst.endereco}`);
        setTimeout(() => process.exit(0), 250);
        return;
      }
      const encerrar = () => {
        inst.fechar().finally(() => process.exit(0));
      };
      process.on('SIGTERM', encerrar);
      process.on('SIGINT', encerrar);
    })
    .catch(err => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
