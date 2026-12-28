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

  it('executa regras verificar, contexto auditar e consultar-par com limite de turnos', () => {
    rodarCli(['attach', '--caminho', repoTemp, '--nome', 'Gov Cli']);

    const outRegras = rodarCli(['regras', 'verificar', '--projeto', 'gov-cli']);
    assert.match(outRegras, /Regras OK/);
    assert.match(outRegras, /hashRegrasVigente=[0-9a-f]{12}/);

    const outCtx = rodarCli(['contexto', 'auditar', '--projeto', 'gov-cli']);
    assert.match(outCtx, /Contexto \[gov-cli\]/);
    assert.match(outCtx, /limiares=nucleo:250000,orquestrador:350000,time:450000/);

    const outP2p = rodarCli([
      'consultar-par',
      '--projeto',
      'gov-cli',
      '--de',
      'time-a',
      '--para',
      'nuc-guia-de-arquitetura',
      '--tipo-destino',
      'nucleo',
      '--assunto',
      'Contrato',
      '--mensagem',
      'Qual o formato do retorno?',
      '--thread',
      'cli-p2p-1',
    ]);
    assert.match(outP2p, /thread=cli-p2p-1/);
    assert.match(outP2p, /turno=1\/1/);

    assert.throws(() =>
      rodarCli([
        'consultar-par',
        '--projeto',
        'gov-cli',
        '--de',
        'time-a',
        '--para',
        'nuc-guia-de-arquitetura',
        '--tipo-destino',
        'nucleo',
        '--assunto',
        'Contrato',
        '--mensagem',
        'Turno extra',
        '--thread',
        'cli-p2p-1',
      ]),
    );
  });
});
