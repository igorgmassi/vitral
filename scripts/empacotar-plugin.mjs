import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pluginOrigem = join(raiz, 'plugin');
const destino = join(raiz, 'dist', 'plugin-vitral');
const sidecarDestino = join(destino, 'sidecars', 'vitral');

function garantirExiste(caminho, mensagem) {
  if (!existsSync(caminho)) {
    throw new Error(`${mensagem} (${caminho})`);
  }
}

garantirExiste(join(raiz, 'packages', 'core', 'dist', 'src', 'index.js'), 'Execute npm run build antes de empacotar');
garantirExiste(join(raiz, 'packages', 'adapters', 'dist', 'src', 'index.js'), 'Execute npm run build antes de empacotar');
garantirExiste(join(raiz, 'packages', 'mcp', 'dist', 'src', 'index.js'), 'Execute npm run build antes de empacotar');
garantirExiste(join(raiz, 'packages', 'sidecar', 'dist', 'src', 'index.js'), 'Execute npm run build antes de empacotar');
garantirExiste(join(raiz, 'packages', 'ui', 'dist', 'index.html'), 'Execute npm run build:ui antes de empacotar');

rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
cpSync(pluginOrigem, destino, { recursive: true });

const uiDestino = join(sidecarDestino, 'ui-dist');
cpSync(join(raiz, 'packages', 'ui', 'dist'), uiDestino, { recursive: true });

for (const pkg of ['core', 'adapters', 'mcp', 'sidecar']) {
  const pkgDest = join(sidecarDestino, 'node_modules', '@vitral', pkg);
  mkdirSync(pkgDest, { recursive: true });
  cpSync(join(raiz, 'packages', pkg, 'package.json'), join(pkgDest, 'package.json'));
  cpSync(join(raiz, 'packages', pkg, 'dist'), join(pkgDest, 'dist'), { recursive: true });
}

const entrypoint = `import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { iniciarServidorSidecar } from './node_modules/@vitral/sidecar/dist/src/index.js';

const pastaAtual = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  args: process.argv.slice(2),
  strict: false,
  options: {
    porta: { type: 'string' },
    abrir: { type: 'boolean' },
  },
});

const porta = values.porta ? Number.parseInt(String(values.porta), 10) : undefined;

iniciarServidorSidecar({
  porta,
  uiDistDir: join(pastaAtual, 'ui-dist'),
  abrirNavegador: Boolean(values.abrir),
  permitirFallbackPorta: true,
})
  .then(inst => {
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
`;

writeFileSync(join(sidecarDestino, 'servidor-sidecar.mjs'), entrypoint, 'utf8');

const mcpEntrypoint = `import { iniciarServidorMcpStdio } from './node_modules/@vitral/mcp/dist/src/index.js';

iniciarServidorMcpStdio();
`;

writeFileSync(join(sidecarDestino, 'mcp-vitral.mjs'), mcpEntrypoint, 'utf8');
console.log(`Bundle do plugin gerado em: ${destino}`);
