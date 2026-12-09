import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origem = join(raiz, 'dist', 'plugin-vitral');
const destino = join(homedir(), '.gemini', 'config', 'plugins', 'vitral');

if (!existsSync(join(origem, 'plugin.json'))) {
  throw new Error('Bundle dist/plugin-vitral não encontrado. Execute npm run pack-plugin primeiro.');
}

try {
  rmSync(destino, { recursive: true, force: true });
} catch {
}
mkdirSync(destino, { recursive: true });
cpSync(origem, destino, { recursive: true, force: true });
console.log(`Plugin instalado em: ${destino}`);
