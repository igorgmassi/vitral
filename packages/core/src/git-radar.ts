import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { carregarEstadoProjeto, carregarManifestoProjeto } from './federacao.js';
import { sanitizarTexto } from './store.js';
import type {
  ArquivoGitAlterado,
  CommitGitResumo,
  ItemGcWorktree,
  RadarGitProjeto,
  RepositorioGitRadar,
  WorktreeGitResumo,
} from './types.js';

const execFileAsync = promisify(execFile);

function executarGit(cwd: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      timeout: 5000,
      maxBuffer: 2 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trimEnd();
  } catch {
    return null;
  }
}

async function executarGitAsync(cwd: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      encoding: 'utf8',
      timeout: 5000,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    });
    return stdout.trimEnd();
  } catch {
    return null;
  }
}

async function executarPool<T, R>(
  itens: T[],
  concorrencia: number,
  fn: (item: T, indice: number) => Promise<R>,
): Promise<R[]> {
  const resultados = new Array<R>(itens.length);
  let proximo = 0;
  const trabalhadores = Array.from({ length: Math.min(concorrencia, Math.max(1, itens.length)) }, async () => {
    while (proximo < itens.length) {
      const idx = proximo;
      proximo += 1;
      resultados[idx] = await fn(itens[idx], idx);
    }
  });
  await Promise.all(trabalhadores);
  return resultados;
}

function parsearStatusPorcelainBranch(saida: string | null): {
  branch: string;
  ahead: number;
  behind: number;
  alterados: ArquivoGitAlterado[];
} {
  let branch = 'HEAD';
  let ahead = 0;
  let behind = 0;
  const alterados: ArquivoGitAlterado[] = [];
  if (!saida) {
    return { branch, ahead, behind, alterados };
  }

  for (const linha of saida.split(/\r?\n/)) {
    if (!linha.trim()) continue;
    if (linha.startsWith('## ')) {
      let cab = linha.slice(3).trim();
      if (cab.startsWith('No commits yet on ')) {
        branch = cab.slice('No commits yet on '.length).trim() || 'HEAD';
        continue;
      }
      const matchTracking = /\s+\[([^\]]+)\]\s*$/.exec(cab);
      if (matchTracking) {
        const info = matchTracking[1];
        const mAhead = /ahead\s+(\d+)/.exec(info);
        const mBehind = /behind\s+(\d+)/.exec(info);
        ahead = mAhead ? Number.parseInt(mAhead[1], 10) || 0 : 0;
        behind = mBehind ? Number.parseInt(mBehind[1], 10) || 0 : 0;
        cab = cab.slice(0, matchTracking.index).trim();
      }
      const pontoIdx = cab.indexOf('...');
      branch = (pontoIdx >= 0 ? cab.slice(0, pontoIdx) : cab).trim() || 'HEAD';
      continue;
    }

    const status = linha.slice(0, 2).trim() || 'M';
    const bruto = linha.slice(3).trim();
    const caminho = bruto.includes(' -> ') ? bruto.split(' -> ').pop()!.trim() : bruto;
    if (caminho) {
      alterados.push({ status, caminho });
    }
  }

  return { branch, ahead, behind, alterados };
}

function parsearLogCommits(logRaw: string | null): CommitGitResumo[] {
  if (!logRaw) return [];
  const commits: CommitGitResumo[] = [];
  for (const linha of logRaw.split(/\r?\n/)) {
    if (!linha.trim()) continue;
    const [hash, autor, data, ...msgRest] = linha.split('\x1f');
    commits.push({
      hash: hash ?? '',
      autor: sanitizarTexto(autor ?? '', 80),
      data: data ?? '',
      mensagem: sanitizarTexto(msgRest.join(' '), 200),
    });
  }
  return commits;
}

function parsearPorcelainWorktrees(porcelain: string | null, repoDir: string): string[] {
  if (!porcelain) return [resolve(repoDir)];
  const caminhos: string[] = [];
  for (const bloco of porcelain.split(/\r?\n\r?\n/)) {
    if (bloco.includes('\nbare') || bloco.trim() === 'bare') continue;
    const linhaWt = bloco.split(/\r?\n/).find(l => l.startsWith('worktree '));
    if (linhaWt) {
      const p = resolve(linhaWt.slice('worktree '.length).trim());
      if (existsSync(p)) caminhos.push(p);
    }
  }
  return caminhos.length > 0 ? caminhos : [resolve(repoDir)];
}

function montarWorktreeResumo(caminho: string, statusOut: string | null, logOut: string | null): WorktreeGitResumo {
  const parsed = parsearStatusPorcelainBranch(statusOut);
  return {
    caminho,
    branch: parsed.branch,
    ahead: parsed.ahead,
    behind: parsed.behind,
    alterados: parsed.alterados,
    commits: parsearLogCommits(logOut),
  };
}

function calcularDriftColisoesSync(
  caminho: string,
  branchBase?: string,
): {
  commitsAtrasBase?: number;
  commitsAFrenteBase?: number;
  colisoesExternas?: string[];
  nivelRisco?: 'OK' | 'DRIFT' | 'COLISAO_EXTERNA';
} {
  if (!branchBase) return {};
  const candidatos = [`origin/${branchBase}`, branchBase];
  let refAlvo = '';
  for (const ref of candidatos) {
    if (executarGit(caminho, ['rev-parse', '--verify', ref]) !== null) {
      refAlvo = ref;
      break;
    }
  }
  if (!refAlvo) return {};
  const mb = executarGit(caminho, ['merge-base', 'HEAD', refAlvo]);
  if (!mb) return {};
  const atrasRaw = executarGit(caminho, ['rev-list', '--count', `${mb}..${refAlvo}`]);
  const frenteRaw = executarGit(caminho, ['rev-list', '--count', `${mb}..HEAD`]);
  const atras = atrasRaw ? Number.parseInt(atrasRaw, 10) || 0 : 0;
  const frente = frenteRaw ? Number.parseInt(frenteRaw, 10) || 0 : 0;
  const diffLocalRaw = executarGit(caminho, ['diff', '--name-only', `${mb}..HEAD`]) ?? '';
  const diffRemotoRaw = executarGit(caminho, ['diff', '--name-only', `${mb}..${refAlvo}`]) ?? '';
  const setLocal = new Set(diffLocalRaw.split(/\r?\n/).map(s => s.trim()).filter(Boolean));
  const colisoes = diffRemotoRaw
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(s => s && setLocal.has(s))
    .sort();
  const nivelRisco = colisoes.length > 0 ? 'COLISAO_EXTERNA' : atras > 0 ? 'DRIFT' : 'OK';
  return {
    commitsAtrasBase: atras,
    commitsAFrenteBase: frente,
    colisoesExternas: colisoes,
    nivelRisco,
  };
}

async function calcularDriftColisoesAsync(
  caminho: string,
  branchBase?: string,
): Promise<{
  commitsAtrasBase?: number;
  commitsAFrenteBase?: number;
  colisoesExternas?: string[];
  nivelRisco?: 'OK' | 'DRIFT' | 'COLISAO_EXTERNA';
}> {
  if (!branchBase) return {};
  let refAlvo = '';
  for (const ref of [`origin/${branchBase}`, branchBase]) {
    if ((await executarGitAsync(caminho, ['rev-parse', '--verify', ref])) !== null) {
      refAlvo = ref;
      break;
    }
  }
  if (!refAlvo) return {};
  const mb = await executarGitAsync(caminho, ['merge-base', 'HEAD', refAlvo]);
  if (!mb) return {};
  const [atrasRaw, frenteRaw, diffLocalRaw, diffRemotoRaw] = await Promise.all([
    executarGitAsync(caminho, ['rev-list', '--count', `${mb}..${refAlvo}`]),
    executarGitAsync(caminho, ['rev-list', '--count', `${mb}..HEAD`]),
    executarGitAsync(caminho, ['diff', '--name-only', `${mb}..HEAD`]),
    executarGitAsync(caminho, ['diff', '--name-only', `${mb}..${refAlvo}`]),
  ]);
  const atras = atrasRaw ? Number.parseInt(atrasRaw, 10) || 0 : 0;
  const frente = frenteRaw ? Number.parseInt(frenteRaw, 10) || 0 : 0;
  const setLocal = new Set((diffLocalRaw ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean));
  const colisoes = (diffRemotoRaw ?? '')
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(s => s && setLocal.has(s))
    .sort();
  const nivelRisco = colisoes.length > 0 ? 'COLISAO_EXTERNA' : atras > 0 ? 'DRIFT' : 'OK';
  return {
    commitsAtrasBase: atras,
    commitsAFrenteBase: frente,
    colisoesExternas: colisoes,
    nivelRisco,
  };
}

function coletarWorktreeDetalhes(caminho: string, branchBase?: string): WorktreeGitResumo {
  const statusOut = executarGit(caminho, ['status', '--porcelain=v1', '--branch']);
  const logOut = executarGit(caminho, ['log', '-n', '6', '--format=%h%x1f%an%x1f%aI%x1f%s']);
  return {
    ...montarWorktreeResumo(caminho, statusOut, logOut),
    ...calcularDriftColisoesSync(caminho, branchBase),
  };
}

async function coletarWorktreeDetalhesAsync(caminho: string, branchBase?: string): Promise<WorktreeGitResumo> {
  const [statusOut, logOut, drift] = await Promise.all([
    executarGitAsync(caminho, ['status', '--porcelain=v1', '--branch']),
    executarGitAsync(caminho, ['log', '-n', '6', '--format=%h%x1f%an%x1f%aI%x1f%s']),
    calcularDriftColisoesAsync(caminho, branchBase),
  ]);
  return {
    ...montarWorktreeResumo(caminho, statusOut, logOut),
    ...drift,
  };
}

export function coletarRadarGitProjeto(slug: string): RadarGitProjeto {
  const manifesto = carregarManifestoProjeto(slug);
  const repositorios: RepositorioGitRadar[] = [];

  for (const repo of manifesto.repositorios) {
    const repoAbs = resolve(repo.caminho);
    if (!existsSync(repoAbs) || !existsSync(join(repoAbs, '.git'))) {
      repositorios.push({
        nome: repo.nome,
        caminho: repoAbs,
        branchBase: repo.branchBase,
        branchAtual: '-',
        worktrees: [],
        erro: 'Diretório Git indisponível',
      });
      continue;
    }

    const listaWt = parsearPorcelainWorktrees(executarGit(repoAbs, ['worktree', 'list', '--porcelain']), repoAbs);
    const worktrees = listaWt.map(wt => coletarWorktreeDetalhes(wt, repo.branchBase));
    const principal = worktrees.find(w => w.caminho.toLowerCase() === repoAbs.toLowerCase()) ?? worktrees[0];

    repositorios.push({
      nome: repo.nome,
      caminho: repoAbs,
      branchBase: repo.branchBase,
      branchAtual: principal?.branch ?? '-',
      worktrees,
    });
  }

  return {
    projeto: manifesto.projeto.slug,
    geradoEm: new Date().toISOString(),
    repositorios,
  };
}

export async function coletarRadarGitProjetoAsync(slug: string): Promise<RadarGitProjeto> {
  const manifesto = carregarManifestoProjeto(slug);

  const entradasRepo = await executarPool(manifesto.repositorios, 8, async repo => {
    const repoAbs = resolve(repo.caminho);
    if (!existsSync(repoAbs) || !existsSync(join(repoAbs, '.git'))) {
      return {
        repo,
        repoAbs,
        listaWt: [] as string[],
        erro: 'Diretório Git indisponível',
      };
    }
    const porcelain = await executarGitAsync(repoAbs, ['worktree', 'list', '--porcelain']);
    return {
      repo,
      repoAbs,
      listaWt: parsearPorcelainWorktrees(porcelain, repoAbs),
      erro: undefined as string | undefined,
    };
  });

  const mapaDetalhes = new Map<string, WorktreeGitResumo>();
  const caminhosUnicos = Array.from(
    new Set(entradasRepo.flatMap(e => e.listaWt)),
  );

  const mapaBase = new Map<string, string>();
  for (const e of entradasRepo) {
    for (const wt of e.listaWt) {
      if (!mapaBase.has(wt.toLowerCase())) {
        mapaBase.set(wt.toLowerCase(), e.repo.branchBase);
      }
    }
  }

  await executarPool(caminhosUnicos, 8, async wt => {
    mapaDetalhes.set(wt.toLowerCase(), await coletarWorktreeDetalhesAsync(wt, mapaBase.get(wt.toLowerCase())));
  });

  const repositorios: RepositorioGitRadar[] = entradasRepo.map(e => {
    if (e.erro) {
      return {
        nome: e.repo.nome,
        caminho: e.repoAbs,
        branchBase: e.repo.branchBase,
        branchAtual: '-',
        worktrees: [],
        erro: e.erro,
      };
    }
    const worktrees = e.listaWt
      .map(wt => mapaDetalhes.get(wt.toLowerCase()))
      .filter((w): w is WorktreeGitResumo => Boolean(w));
    const principal = worktrees.find(w => w.caminho.toLowerCase() === e.repoAbs.toLowerCase()) ?? worktrees[0];
    return {
      nome: e.repo.nome,
      caminho: e.repoAbs,
      branchBase: e.repo.branchBase,
      branchAtual: principal?.branch ?? '-',
      worktrees,
    };
  });

  return {
    projeto: manifesto.projeto.slug,
    geradoEm: new Date().toISOString(),
    repositorios,
  };
}

function listarWorktreesAutorizados(slug: string): Set<string> {
  const manifesto = carregarManifestoProjeto(slug);
  const autorizados = new Set<string>();
  for (const repo of manifesto.repositorios) {
    const repoAbs = resolve(repo.caminho);
    if (!existsSync(repoAbs) || !existsSync(join(repoAbs, '.git'))) continue;
    autorizados.add(repoAbs.toLowerCase());
    for (const wt of parsearPorcelainWorktrees(executarGit(repoAbs, ['worktree', 'list', '--porcelain']), repoAbs)) {
      autorizados.add(wt.toLowerCase());
    }
  }
  return autorizados;
}

async function listarWorktreesAutorizadosAsync(slug: string): Promise<Set<string>> {
  const manifesto = carregarManifestoProjeto(slug);
  const autorizados = new Set<string>();
  await executarPool(manifesto.repositorios, 8, async repo => {
    const repoAbs = resolve(repo.caminho);
    if (!existsSync(repoAbs) || !existsSync(join(repoAbs, '.git'))) return;
    autorizados.add(repoAbs.toLowerCase());
    const porcelain = await executarGitAsync(repoAbs, ['worktree', 'list', '--porcelain']);
    for (const wt of parsearPorcelainWorktrees(porcelain, repoAbs)) {
      autorizados.add(wt.toLowerCase());
    }
  });
  return autorizados;
}

function validarArquivoRelativoGit(arquivo: string): string {
  const rel = arquivo.trim();
  if (!rel || rel.includes('..') || rel.includes(':') || rel.startsWith('-') || rel.startsWith('\\')) {
    throw new Error('Caminho de arquivo inválido');
  }
  return rel;
}

function lerPreviewArquivoUntracked(wtAbs: string, rel: string): string {
  const candidato = resolve(wtAbs, rel);
  if (
    candidato.toLowerCase().startsWith(`${wtAbs.toLowerCase()}${sep}`) &&
    existsSync(candidato) &&
    statSync(candidato).isFile()
  ) {
    const bruto = readFileSync(candidato, 'utf8').slice(0, 12000);
    return `--- /dev/null\n+++ b/${rel}\n${bruto
      .split(/\r?\n/)
      .map(l => `+${l}`)
      .join('\n')}`;
  }
  return '';
}

export function lerDiffGitSeguro(
  slug: string,
  caminhoWorktree: string,
  alvo: { arquivo?: string; commit?: string },
): { titulo: string; diff: string } {
  const wtAbs = resolve(caminhoWorktree);
  const autorizados = listarWorktreesAutorizados(slug);
  if (!autorizados.has(wtAbs.toLowerCase())) {
    throw new Error('Worktree não autorizado neste projeto');
  }

  if (alvo.commit) {
    const sha = alvo.commit.trim();
    if (!/^[0-9a-fA-F]{4,40}$/.test(sha)) {
      throw new Error('Hash de commit inválido');
    }
    const diff = executarGit(wtAbs, ['show', '--stat', '--patch', '--no-color', sha]) ?? '';
    return {
      titulo: `Commit ${sha}`,
      diff: sanitizarTexto(diff || '(Sem alterações de texto neste commit)', 40000),
    };
  }

  if (alvo.arquivo) {
    const rel = validarArquivoRelativoGit(alvo.arquivo);
    let diff = executarGit(wtAbs, ['diff', 'HEAD', '--no-color', '--', rel]) ?? '';
    if (!diff.trim()) {
      diff = executarGit(wtAbs, ['diff', '--no-color', '--', rel]) ?? '';
    }
    if (!diff.trim()) {
      diff = lerPreviewArquivoUntracked(wtAbs, rel);
    }
    return {
      titulo: `Diff de ${rel}`,
      diff: sanitizarTexto(diff || '(Arquivo binário ou sem diff textual)', 40000),
    };
  }

  throw new Error('Informe arquivo ou commit para visualizar o diff');
}

export async function lerDiffGitSeguroAsync(
  slug: string,
  caminhoWorktree: string,
  alvo: { arquivo?: string; commit?: string },
  autorizadosCache?: Set<string>,
): Promise<{ titulo: string; diff: string }> {
  const wtAbs = resolve(caminhoWorktree);
  const autorizados = autorizadosCache ?? (await listarWorktreesAutorizadosAsync(slug));
  if (!autorizados.has(wtAbs.toLowerCase())) {
    throw new Error('Worktree não autorizado neste projeto');
  }

  if (alvo.commit) {
    const sha = alvo.commit.trim();
    if (!/^[0-9a-fA-F]{4,40}$/.test(sha)) {
      throw new Error('Hash de commit inválido');
    }
    const diff = (await executarGitAsync(wtAbs, ['show', '--stat', '--patch', '--no-color', sha])) ?? '';
    return {
      titulo: `Commit ${sha}`,
      diff: sanitizarTexto(diff || '(Sem alterações de texto neste commit)', 40000),
    };
  }

  if (alvo.arquivo) {
    const rel = validarArquivoRelativoGit(alvo.arquivo);
    let diff = (await executarGitAsync(wtAbs, ['diff', 'HEAD', '--no-color', '--', rel])) ?? '';
    if (!diff.trim()) {
      diff = (await executarGitAsync(wtAbs, ['diff', '--no-color', '--', rel])) ?? '';
    }
    if (!diff.trim()) {
      diff = lerPreviewArquivoUntracked(wtAbs, rel);
    }
    return {
      titulo: `Diff de ${rel}`,
      diff: sanitizarTexto(diff || '(Arquivo binário ou sem diff textual)', 40000),
    };
  }

  throw new Error('Informe arquivo ou commit para visualizar o diff');
}

export function avaliarGcWorktrees(slug: string, executar = false): ItemGcWorktree[] {
  const estado = carregarEstadoProjeto(slug);
  const ordensAtivas = estado.ordens.filter(
    o => o.status !== 'concluida' && o.status !== 'cancelada' && o.status !== 'rascunho',
  );
  const radar = coletarRadarGitProjeto(slug);
  const itens: ItemGcWorktree[] = [];

  for (const repo of radar.repositorios) {
    const repoAbs = resolve(repo.caminho);
    for (const wt of repo.worktrees) {
      if (resolve(wt.caminho).toLowerCase() === repoAbs.toLowerCase()) continue;
      const nomeWt = basename(wt.caminho);
      const sujo = wt.alterados.length > 0;
      const frente = wt.commitsAFrenteBase ?? wt.ahead ?? 0;
      const ehEfemero = nomeWt.includes('-previa-') || nomeWt.includes('-rev-') || nomeWt.startsWith('tmp-');
      const vinculadoOrdem = ordensAtivas.some(
        o => o.worktree && resolve(o.worktree).toLowerCase() === resolve(wt.caminho).toLowerCase(),
      );

      let classificacao: ItemGcWorktree['classificacao'] = 'ATIVO_MANTER';
      let motivo = 'worktree ativo com alteracoes ou commits nao mesclados';
      if (vinculadoOrdem) {
        classificacao = 'ATIVO_MANTER';
        motivo = 'vinculado a ordem ativa';
      } else if (ehEfemero) {
        classificacao = 'EFEMERO_REMOVIVEL';
        motivo = 'worktree efemero (previa/review/tmp)';
      } else if (frente === 0 && !sujo) {
        classificacao = 'MESCLADO_REMOVIVEL';
        motivo = '0 commits a frente e arvore limpa';
      }

      let removido = false;
      if (executar && classificacao !== 'ATIVO_MANTER') {
        const res = executarGit(repoAbs, ['worktree', 'remove', '--force', wt.caminho]);
        if (res !== null) {
          executarGit(repoAbs, ['worktree', 'prune']);
          removido = true;
        }
      }

      itens.push({
        worktree: nomeWt,
        caminho: wt.caminho,
        repositorio: repo.nome,
        classificacao,
        motivo,
        commitsAFrente: frente,
        sujo,
        removido,
      });
    }
  }
  return itens;
}
