import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { AdaptadorGitHubCli, criarAdaptadorBoard } from '../src/index.js';

describe('@vitral/adapters', () => {
  let homeTemp = '';
  let repoTemp = '';
  const prevHome = process.env.VITRAL_HOME;

  beforeEach(() => {
    homeTemp = mkdtempSync(join(tmpdir(), 'vitral-adp-home-'));
    repoTemp = mkdtempSync(join(tmpdir(), 'vitral-adp-repo-'));
    process.env.VITRAL_HOME = homeTemp;
  });

  afterEach(() => {
    process.env.VITRAL_HOME = prevHome;
    rmSync(homeTemp, { recursive: true, force: true });
    rmSync(repoTemp, { recursive: true, force: true });
  });

  it('lê checklist Markdown local corretamente', async () => {
    writeFileSync(
      join(repoTemp, 'board.md'),
      '# Backlog\n- [ ] Criar endpoint\n- [x] Configurar testes\n- [ ] Documentar\n',
      'utf8',
    );
    const adaptador = criarAdaptadorBoard('local-markdown');
    const itens = await adaptador.listarItens({
      slugProjeto: 'demo',
      caminhoRaiz: repoTemp,
      adaptador: 'local-markdown',
    });

    assert.equal(itens.length, 3);
    assert.equal(itens[0].estado, 'aberto');
    assert.equal(itens[1].estado, 'concluido');

    const resumo = await adaptador.obterResumo({
      slugProjeto: 'demo',
      caminhoRaiz: repoTemp,
      adaptador: 'local-markdown',
    });
    assert.equal(resumo.abertos, 2);
    assert.equal(resumo.concluidos, 1);
  });

  it('degrada graciosamente no adaptador GitHub quando fora de repositório autenticado', async () => {
    const adaptador = new AdaptadorGitHubCli();
    const itens = await adaptador.listarItens({
      slugProjeto: 'demo',
      caminhoRaiz: repoTemp,
      adaptador: 'github',
    });
    assert.equal(Array.isArray(itens), true);
  });
});
