import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { sanitizarTexto } from '@vitral/core';

export interface SessaoTmuxInfo {
  nome: string;
  janelas: number;
  anexada: boolean;
  criadaEm: string;
}

const REGEX_NOME_SESSAO = /^[a-zA-Z0-9._-]{1,48}$/;
const TECLAS_ESPECIAIS_PERMITIDAS = new Set(['Enter', 'C-c', 'C-d', 'C-l', 'Up', 'Down', 'Tab']);

function resolverBinarioTmux(): string {
  const candidatos = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux', '/usr/bin/tmux', 'tmux'];
  for (const c of candidatos) {
    if (c === 'tmux' || existsSync(c)) {
      try {
        execFileSync(c, ['-V'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 });
        return c;
      } catch {
      }
    }
  }
  return '';
}

export function verificarTmuxDisponivel(): { disponivel: boolean; binario: string; versao: string } {
  const bin = resolverBinarioTmux();
  if (!bin) {
    return { disponivel: false, binario: '', versao: '' };
  }
  try {
    const out = execFileSync(bin, ['-V'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 }).trim();
    return { disponivel: true, binario: bin, versao: out };
  } catch {
    return { disponivel: false, binario: '', versao: '' };
  }
}

export function validarNomeSessaoTmux(nome: string): string {
  const limpo = nome.trim();
  if (!REGEX_NOME_SESSAO.test(limpo)) {
    throw new Error('Nome de sessão tmux inválido (use apenas letras, números, ".", "_" e "-", máx 48).');
  }
  return limpo;
}

function mascararSaidaTerminal(texto: string): string {
  return texto
    .replace(/\bBearer\s+[A-Za-z0-9._-]{16,}/gi, 'Bearer [MASCARADO]')
    .replace(/\b(ghp|gho|github_pat)_[A-Za-z0-9_]{12,}/g, '$1_[MASCARADO]')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}/g, 'sk-[MASCARADO]')
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF_MASCARADO]');
}

export function listarSessoesTmux(): SessaoTmuxInfo[] {
  const bin = resolverBinarioTmux();
  if (!bin) return [];
  try {
    const out = execFileSync(
      bin,
      ['list-sessions', '-F', '#{session_name}|#{session_windows}|#{session_attached}|#{session_created}'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 3000 },
    );
    const sessoes: SessaoTmuxInfo[] = [];
    for (const linha of out.split(/\r?\n/)) {
      const s = linha.trim();
      if (!s) continue;
      const [nome, janelasStr, anexStr, createdStr] = s.split('|');
      if (!nome) continue;
      const epochSec = Number.parseInt(createdStr || '0', 10);
      sessoes.push({
        nome,
        janelas: Number.parseInt(janelasStr || '1', 10) || 1,
        anexada: anexStr === '1',
        criadaEm: epochSec > 0 ? new Date(epochSec * 1000).toISOString() : '',
      });
    }
    return sessoes;
  } catch (err) {
    const msg = err instanceof Error ? `${err.message} ${String((err as { stderr?: unknown }).stderr ?? '')}` : '';
    if (/no server running|no current|error connecting/i.test(msg)) {
      return [];
    }
    return [];
  }
}

export function criarSessaoTmux(nome: string, cwd?: string): { nome: string; cwd: string } {
  const bin = resolverBinarioTmux();
  if (!bin) throw new Error('tmux não está disponível neste host.');
  const sessao = validarNomeSessaoTmux(nome);
  const pasta = cwd?.trim() ? resolve(cwd.trim()) : homedir();
  if (!existsSync(pasta) || !statSync(pasta).isDirectory()) {
    throw new Error(`Diretório não encontrado para sessão tmux: ${pasta}`);
  }
  execFileSync(bin, ['new-session', '-d', '-s', sessao, '-c', pasta], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 4000,
  });
  return { nome: sessao, cwd: pasta };
}

export function capturarPainelTmux(
  nome: string,
  linhas = 160,
): { sessao: string; conteudo: string; capturadoEm: string } {
  const bin = resolverBinarioTmux();
  if (!bin) throw new Error('tmux não está disponível neste host.');
  const sessao = validarNomeSessaoTmux(nome);
  const qtd = Math.max(20, Math.min(500, Math.floor(linhas)));
  const out = execFileSync(bin, ['capture-pane', '-p', '-t', sessao, '-S', `-${qtd}`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 3000,
  });
  const mascarado = mascararSaidaTerminal(sanitizarTexto(out, 32_000));
  return {
    sessao,
    conteudo: mascarado,
    capturadoEm: new Date().toISOString(),
  };
}

export function enviarParaTmux(
  nome: string,
  dados: {
    texto?: string;
    teclaEspecial?: string;
    enviarEnter?: boolean;
  },
): { ok: boolean } {
  const bin = resolverBinarioTmux();
  if (!bin) throw new Error('tmux não está disponível neste host.');
  const sessao = validarNomeSessaoTmux(nome);

  if (typeof dados.texto === 'string' && dados.texto.length > 0) {
    const cmdTexto = dados.texto.slice(0, 1000).replace(/[\r\n]+/g, ' ');
    execFileSync(bin, ['send-keys', '-t', sessao, '-l', '--', cmdTexto], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 3000,
    });
    if (dados.enviarEnter !== false) {
      execFileSync(bin, ['send-keys', '-t', sessao, 'Enter'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 3000,
      });
    }
    return { ok: true };
  }

  if (typeof dados.teclaEspecial === 'string' && dados.teclaEspecial.trim()) {
    const tecla = dados.teclaEspecial.trim();
    if (!TECLAS_ESPECIAIS_PERMITIDAS.has(tecla)) {
      throw new Error(`Tecla especial não permitida: ${tecla}`);
    }
    execFileSync(bin, ['send-keys', '-t', sessao, tecla], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 3000,
    });
    return { ok: true };
  }

  throw new Error('Informe texto ou teclaEspecial para enviar ao tmux.');
}

export function encerrarSessaoTmux(nome: string): { ok: boolean } {
  const bin = resolverBinarioTmux();
  if (!bin) throw new Error('tmux não está disponível neste host.');
  const sessao = validarNomeSessaoTmux(nome);
  execFileSync(bin, ['kill-session', '-t', sessao], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 3000,
  });
  return { ok: true };
}
