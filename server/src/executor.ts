import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { delimiter, dirname, extname, isAbsolute, join } from 'node:path';
import type { SendMessageResponse, ChatMessage } from '@shared';
import { getAdapter } from './cli-adapters/index.js';
import { getImages } from './image-handler.js';
import { getDefaultWorkspaceDir } from './config.js';

export interface ExecuteOptions {
  cliId: string;
  text: string;
  imageIds: string[];
  cwd?: string;
  history?: ChatMessage[];
  nativeSessionId?: string;
}

function isDirectory(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function resolveExecutionCwd(cwd?: string): string {
  if (cwd && isDirectory(cwd)) return cwd;
  return getDefaultWorkspaceDir();
}

function buildDisplayCommand(command: string, args: string[]): string {
  return [command, ...args].map((part) => (part.includes(' ') ? `"${part}"` : part)).join(' ');
}

function findWindowsCommand(command: string): string | undefined {
  if (process.platform !== 'win32' || isAbsolute(command) || command.includes('\\') || command.includes('/')) {
    return undefined;
  }
  const pathDirs = (process.env.PATH || '').split(delimiter).filter(Boolean);
  const extensions = (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .filter(Boolean);
  for (const dir of pathDirs) {
    for (const ext of extensions) {
      const candidate = join(dir, command + ext.toLowerCase());
      if (existsSync(candidate)) return candidate;
      const upperCandidate = join(dir, command + ext.toUpperCase());
      if (existsSync(upperCandidate)) return upperCandidate;
    }
  }
  return undefined;
}

function resolveNpmCmdShim(command: string, args: string[]): { command: string; args: string[] } {
  if (process.platform !== 'win32') return { command, args };
  const resolved = findWindowsCommand(command) || command;
  if (!['.cmd', '.bat'].includes(extname(resolved).toLowerCase())) {
    return { command: resolved, args };
  }

  try {
    const content = readFileSync(resolved, 'utf-8');
    const match = content.match(/"%dp0%\\([^"]+\.js)"/i);
    if (match) {
      return {
        command: 'node',
        args: [join(dirname(resolved), match[1]), ...args],
      };
    }
  } catch {
    // Fall through to the original command if the shim cannot be parsed.
  }

  return { command: resolved, args };
}

function spawnCli(command: string, args: string[], cwd: string) {
  const resolved = resolveNpmCmdShim(command, args);
  return spawn(resolved.command, resolved.args, {
    cwd,
    env: process.env,
    stdio: ['pipe', 'pipe', 'pipe'] as const,
  });
}

export function testCliCommand(command: string): Promise<{ version: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawnCli(command, ['--version'], getDefaultWorkspaceDir());
    let output = '';
    proc.stdout.on('data', (d: Buffer) => { output += d.toString(); });
    proc.stderr.on('data', (d: Buffer) => { output += d.toString(); });
    proc.on('close', (code) => {
      if (code === 0) resolve({ version: output.trim() });
      else reject(new Error(output.trim() || `exit code ${code}`));
    });
    proc.on('error', (err) => reject(err));
    proc.stdin.end();
    // Timeout
    setTimeout(() => { proc.kill(); reject(new Error('timeout')); }, 5000);
  });
}

export function executeCommand(options: ExecuteOptions): Promise<SendMessageResponse> {
  const { cliId, text, imageIds, cwd } = options;
  const adapter = getAdapter(cliId);

  if (!adapter) {
    return Promise.reject(new Error(`CLI adapter not found: ${cliId}`));
  }
  if (!adapter.config.enabled) {
    return Promise.reject(new Error(`CLI is disabled: ${cliId}`));
  }

  const images = getImages(imageIds);
  const imagePaths = images.map((img) => img.filePath);
  const spawnArgs = options.nativeSessionId && adapter.buildResumeArgs
    ? adapter.buildResumeArgs(options.nativeSessionId, { text, imagePaths })
    : options.history && options.history.length > 0
    ? adapter.buildContextArgs(options.history, { text, imagePaths })
    : adapter.buildSpawnArgs(text, imagePaths);
  const execCwd = resolveExecutionCwd(cwd);

  return new Promise((resolve, reject) => {
    const proc = spawnCli(adapter.config.command, spawnArgs, execCwd);

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data: Buffer) => {
      stdout += data.toString();
    });

    proc.stderr.on('data', (data: Buffer) => {
      stderr += data.toString();
    });

    proc.on('close', (code) => {
      const displayCmd = buildDisplayCommand(adapter.config.command, spawnArgs);
      const parsed = adapter.parseOutput?.(stdout, stderr);
      resolve({
        command: displayCmd,
        output: parsed?.output ?? stdout + (stderr ? `\n[stderr]\n${stderr}` : ''),
        exitCode: code ?? -1,
        nativeSessionId: parsed?.nativeSessionId,
      });
    });

    proc.on('error', (err) => {
      reject(new Error(`Failed to start ${adapter.config.command}: ${err.message}`));
    });

    // Close stdin for non-interactive mode
    proc.stdin.end();
  });
}

export interface StreamChunk {
  type: 'stdout' | 'stderr' | 'done' | 'error';
  data?: string;
  command?: string;
  exitCode?: number;
  nativeSessionId?: string;
}

export async function* executeCommandStream(options: ExecuteOptions): AsyncGenerator<StreamChunk> {
  const { cliId, text, imageIds, cwd } = options;
  const adapter = getAdapter(cliId);

  if (!adapter) throw new Error(`CLI adapter not found: ${cliId}`);
  if (!adapter.config.enabled) throw new Error(`CLI is disabled: ${cliId}`);

  const images = getImages(imageIds);
  const imagePaths = images.map((img) => img.filePath);
  const spawnArgs = options.nativeSessionId && adapter.buildResumeArgs
    ? adapter.buildResumeArgs(options.nativeSessionId, { text, imagePaths })
    : options.history && options.history.length > 0
    ? adapter.buildContextArgs(options.history, { text, imagePaths })
    : adapter.buildSpawnArgs(text, imagePaths);
  const execCwd = resolveExecutionCwd(cwd);
  const displayCmd = buildDisplayCommand(adapter.config.command, spawnArgs);

  const proc = spawnCli(adapter.config.command, spawnArgs, execCwd);

  proc.stdin.end();

  const queue: StreamChunk[] = [];
  let drain: (() => void) | null = null;
  let finished = false;
  let stdout = '';
  let stderr = '';

  function enqueue(chunk: StreamChunk) {
    queue.push(chunk);
    if (drain) { drain(); drain = null; }
  }

  proc.stdout.on('data', (data: Buffer) => {
    const text = data.toString();
    if (adapter.parseOutput) stdout += text;
    else enqueue({ type: 'stdout', data: text });
  });
  proc.stderr.on('data', (data: Buffer) => {
    const text = data.toString();
    if (adapter.parseOutput) stderr += text;
    else enqueue({ type: 'stderr', data: text });
  });
  proc.on('close', (code) => {
    const parsed = adapter.parseOutput?.(stdout, stderr);
    if (parsed?.output) enqueue({ type: 'stdout', data: parsed.output });
    enqueue({
      type: 'done',
      command: displayCmd,
      exitCode: code ?? -1,
      nativeSessionId: parsed?.nativeSessionId,
    });
    finished = true;
  });
  proc.on('error', (err) => { enqueue({ type: 'error', data: err.message }); finished = true; });

  while (true) {
    if (queue.length > 0) {
      yield queue.shift()!;
    } else if (finished) {
      break;
    } else {
      await new Promise<void>((r) => { drain = r; });
    }
  }
}
