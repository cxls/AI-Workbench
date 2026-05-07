import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppConfig, CliConfig } from '@shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = resolve(__dirname, '..', '..');

export interface RuntimeConfig {
  dataDir: string;
  clientDistDir: string;
  defaultWorkspaceDir: string;
  host: string;
  port: number;
}

const runtime: RuntimeConfig = {
  dataDir: process.env.AI_WORKBENCH_HOME
    ? resolve(process.env.AI_WORKBENCH_HOME)
    : join(homedir(), '.ai-workbench'),
  clientDistDir: join(PACKAGE_ROOT, 'client', 'dist'),
  defaultWorkspaceDir: process.cwd(),
  host: process.env.AI_WORKBENCH_HOST || '127.0.0.1',
  port: Number(process.env.AI_WORKBENCH_PORT || '9876'),
};

export function configureRuntime(partial: Partial<RuntimeConfig>): RuntimeConfig {
  if (partial.dataDir) runtime.dataDir = resolve(partial.dataDir);
  if (partial.clientDistDir) runtime.clientDistDir = resolve(partial.clientDistDir);
  if (partial.defaultWorkspaceDir) runtime.defaultWorkspaceDir = resolve(partial.defaultWorkspaceDir);
  if (partial.host) runtime.host = partial.host;
  if (partial.port) runtime.port = partial.port;
  return getRuntimeConfig();
}

export function getRuntimeConfig(): RuntimeConfig {
  return { ...runtime };
}

function getConfigPath(): string {
  return join(getDataDir(), 'config.json');
}

function builtinClis(): Record<string, CliConfig> {
  return {
    claude: {
      id: 'claude',
      name: 'Claude Code',
      command: 'claude',
      enabled: true,
      imageRefPrefix: '@',
      defaultArgs: [],
      supportsInteractiveSession: true,
      builtin: true,
    },
    gemini: {
      id: 'gemini',
      name: 'Gemini CLI',
      command: 'gemini',
      enabled: true,
      imageRefPrefix: '@',
      defaultArgs: [],
      supportsInteractiveSession: true,
      builtin: true,
    },
    kimi: {
      id: 'kimi',
      name: 'Kimi Code',
      command: 'kimi',
      enabled: false,
      imageRefPrefix: '@',
      defaultArgs: [],
      supportsInteractiveSession: true,
      builtin: true,
    },
  };
}

function defaultConfig(): AppConfig {
  return {
    clis: builtinClis(),
    uploadDir: getUploadsDir(),
    port: runtime.port,
  };
}

let config: AppConfig;

export function initConfig(): AppConfig {
  const dataDir = getDataDir();
  const uploadsDir = getUploadsDir();
  const configPath = getConfigPath();

  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
  }
  if (!existsSync(uploadsDir)) {
    mkdirSync(uploadsDir, { recursive: true });
  }

  if (existsSync(configPath)) {
    const raw = readFileSync(configPath, 'utf-8');
    const saved = JSON.parse(raw) as AppConfig;
    // Merge: start with builtins, overlay saved custom entries
    const merged = builtinClis();
    for (const [id, cli] of Object.entries(saved.clis || {})) {
      merged[id] = cli;
    }
    config = {
      ...defaultConfig(),
      ...saved,
      clis: merged,
      uploadDir: uploadsDir,
      port: saved.port || runtime.port,
    };
  } else {
    config = defaultConfig();
    writeFileSync(configPath, JSON.stringify(config, null, 2));
  }

  return config;
}

export function getConfig(): AppConfig {
  return config;
}

export function updateConfig(partial: Partial<AppConfig>): AppConfig {
  config = { ...config, ...partial, uploadDir: getUploadsDir() };
  writeFileSync(getConfigPath(), JSON.stringify(config, null, 2));
  return config;
}

export function getPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getDataDir(): string {
  return runtime.dataDir;
}

export function getUploadsDir(): string {
  return join(getDataDir(), 'uploads');
}

export function getClientDistDir(): string {
  return runtime.clientDistDir;
}

export function getDefaultWorkspaceDir(): string {
  return runtime.defaultWorkspaceDir;
}

export function getServerHost(): string {
  return runtime.host;
}

export function getServerPort(): number {
  return runtime.port;
}

export function getCliConfig(id: string): CliConfig | undefined {
  return config.clis[id];
}

export function upsertCliConfig(cli: CliConfig): AppConfig {
  config.clis[cli.id] = cli;
  writeFileSync(getConfigPath(), JSON.stringify(config, null, 2));
  return config;
}

export function deleteCliConfig(id: string): boolean {
  const existing = config.clis[id];
  if (!existing) return false;
  // Can't delete built-in CLIs
  if (existing.builtin) return false;
  delete config.clis[id];
  writeFileSync(getConfigPath(), JSON.stringify(config, null, 2));
  return true;
}
