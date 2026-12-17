#!/usr/bin/env node
import { iniciarServidorMcpStdio } from './server.js';

export * from './server.js';

const ehBinarioDireto =
  Boolean(process.argv[1]) &&
  (process.argv[1].endsWith('/index.js') || process.argv[1].endsWith('\\index.js') || process.argv[1].includes('vitral-mcp'));

if (ehBinarioDireto) {
  iniciarServidorMcpStdio();
}
