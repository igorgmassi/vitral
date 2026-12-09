import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'node:test';

const cliDistPath = resolve(dirname(fileURLToPath(import.meta.url)), '../src/cli.js');

describe('@vitral/cli', () => {
  let homeTemp = '';
  let repoTemp = '';

  beforeEach(() => {
    homeTemp = mkdtempSync(join(tmpdir(), 'vitral-cli-home-'));
    repoTemp = mkdtempSync(join(tmpdir(), 'vitral-cli-repo-'));
  });

  afterEach(() => {
    rmSync(homeTemp, { recursive: true, force: true });
    rmSync(repoTemp, { recursive: true, force: true });
  });

  function rodarCli(args: string[]): string {
    return execFileSync(process.execPath, [cliDistPath, ...args], {
      env: { ...process.env, VITRAL_HOME: homeTemp },
      encoding: 'utf8',
    });
  }

  it('executa attach, despacho de ordem, pedido/resposta de APR e painel via subprocesso', () => {
    const outAttach = rodarCli(['attach', '--caminho', repoTemp, '--nome', 'Cli Demo']);
    assert.match(outAttach, /Projeto anexado: Cli Demo \(cli-demo\)/);

    const outOrd = rodarCli([
      'ordem',
      'despachar',
      '--titulo',
      'Implementar fluxo base',
      '--time',
      'time-a',
      '--repos',
      'cli-demo',
    ]);
    assert.match(outOrd, /Ordem criada: ORD-0001/);

    const outAprPedir = rodarCli([
      'apr',
      'pedir',
      '--de',
      'time-a',
      '--tipo',
      'MERGE',
      '--ordem',
      'ORD-0001',
      '--titulo',
      'Aprovar integracao local',
    ]);
    assert.match(outAprPedir, /Aprovação criada: APR-0001/);

    const outAprResp = rodarCli([
      'apr',
      'responder',
      '--id',
      'APR-0001',
      '--decisao',
      'aprovada',
      '--nota',
      'Validado',
    ]);
    assert.match(outAprResp, /APR-0001 atualizada para aprovada/);

    const outPainel = rodarCli(['painel']);
    assert.match(outPainel, /Painel Vitral — Cli Demo/);
    assert.match(outPainel, /ORD-0001/);
  });
});
