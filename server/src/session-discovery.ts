import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import type { DiscoveredSession, SessionMessage } from '@shared';

// --- Claude Code session discovery ---

function getClaudeProjectsDir(): string {
  return resolve(homedir(), '.claude', 'projects');
}

function dirToProjectPath(dirName: string): string {
  // Claude encodes paths: D--ui-work-project → D:\ui-work\project
  return dirName.replace(/--/g, ':\\').replace(/-/g, '\\');
}

export function discoverClaudeSessions(): DiscoveredSession[] {
  const projectsDir = getClaudeProjectsDir();
  if (!existsSync(projectsDir)) return [];

  const sessions: DiscoveredSession[] = [];
  const projectDirs = readdirSync(projectsDir, { withFileTypes: true });

  for (const dir of projectDirs) {
    if (!dir.isDirectory()) continue;
    const projectPath = join(projectsDir, dir.name);
    const files = readdirSync(projectPath);

    for (const file of files) {
      if (!file.endsWith('.jsonl')) continue;
      // Skip subagent files (in subdirectories)
      const sessionId = file.replace('.jsonl', '');
      if (!/^[0-9a-f-]{36}$/.test(sessionId)) continue;

      const filePath = join(projectPath, file);
      try {
        const session = parseClaudeJsonl(sessionId, filePath, dirToProjectPath(dir.name));
        if (session) sessions.push(session);
      } catch {
        // Skip unreadable files
      }
    }
  }

  // Sort by most recent first
  sessions.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return sessions;
}

function parseClaudeJsonl(sessionId: string, filePath: string, cwd: string): DiscoveredSession | null {
  const content = readFileSync(filePath, 'utf-8');
  const lines = content.split('\n').filter(Boolean);

  let firstUserMessage = '';
  let createdAt = '';
  let updatedAt = '';
  let messageCount = 0;

  for (const line of lines) {
    try {
      const entry = JSON.parse(line);

      // Track timestamps
      if (entry.timestamp) {
        if (!createdAt) createdAt = entry.timestamp;
        updatedAt = entry.timestamp;
      }

      // Extract first user message for title
      if (entry.type === 'user' && entry.message?.role === 'user') {
        messageCount++;
        if (!firstUserMessage) {
          const content = entry.message.content;
          if (typeof content === 'string') {
            firstUserMessage = content;
          } else if (Array.isArray(content)) {
            const textPart = content.find((c: any) => c.type === 'text');
            if (textPart) firstUserMessage = textPart.text;
          }
        }
      }

      if (entry.type === 'assistant' && entry.message?.role === 'assistant') {
        messageCount++;
      }
    } catch {
      // Skip malformed lines
    }
  }

  if (!createdAt) {
    const stat = statSync(filePath);
    createdAt = stat.birthtime.toISOString();
    updatedAt = stat.mtime.toISOString();
  }

  // Generate title from first message (truncate to 60 chars)
  const title = firstUserMessage
    ? firstUserMessage.replace(/\n/g, ' ').slice(0, 60) + (firstUserMessage.length > 60 ? '...' : '')
    : `Session ${sessionId.slice(0, 8)}`;

  return {
    sessionId,
    cliId: 'claude',
    title,
    cwd,
    createdAt,
    updatedAt,
    messageCount,
    source: 'claude-jsonl',
  };
}

// Read messages from a Claude Code session JSONL
export function readClaudeSessionMessages(sessionId: string): SessionMessage[] {
  const projectsDir = getClaudeProjectsDir();
  const projectDirs = readdirSync(projectsDir, { withFileTypes: true });

  for (const dir of projectDirs) {
    if (!dir.isDirectory()) continue;
    const filePath = join(projectsDir, dir.name, `${sessionId}.jsonl`);
    if (!existsSync(filePath)) continue;

    const content = readFileSync(filePath, 'utf-8');
    const lines = content.split('\n').filter(Boolean);
    const messages: SessionMessage[] = [];

    for (const line of lines) {
      try {
        const entry = JSON.parse(line);

        if (entry.type === 'user' && entry.message?.role === 'user') {
          const content = entry.message.content;
          let text = '';
          if (typeof content === 'string') {
            text = content;
          } else if (Array.isArray(content)) {
            const textPart = content.find((c: any) => c.type === 'text');
            if (textPart) text = textPart.text;
          }
          if (text) {
            messages.push({
              role: 'user',
              content: text,
              timestamp: entry.timestamp || '',
            });
          }
        }

        if (entry.type === 'assistant' && entry.message?.role === 'assistant') {
          const content = entry.message.content;
          let text = '';
          if (Array.isArray(content)) {
            const textParts = content
              .filter((c: any) => c.type === 'text')
              .map((c: any) => c.text);
            text = textParts.join('\n');
          }
          if (text) {
            messages.push({
              role: 'assistant',
              content: text,
              timestamp: entry.timestamp || '',
            });
          }
        }
      } catch {
        // Skip
      }
    }

    return messages;
  }

  return [];
}

// --- Gemini CLI session discovery ---

function getGeminiTmpDir(): string {
  return resolve(homedir(), '.gemini', 'tmp');
}

function readGeminiProjectRoot(projectDir: string): string {
  const marker = join(projectDir, '.project_root');
  if (!existsSync(marker)) return '';
  return readFileSync(marker, 'utf-8').trim();
}

function readJsonLines(filePath: string): any[] {
  return readFileSync(filePath, 'utf-8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return undefined;
      }
    })
    .filter(Boolean);
}

function geminiUserText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part: any) => part?.text)
    .filter(Boolean)
    .join('\n');
}

function parseGeminiJsonl(filePath: string, cwd: string): DiscoveredSession | null {
  const entries = readJsonLines(filePath);
  const header = entries.find((entry) => entry?.sessionId);
  const sessionId = header?.sessionId;
  if (!sessionId) return null;

  let title = '';
  let createdAt = header.startTime || '';
  let updatedAt = header.lastUpdated || '';
  let messageCount = 0;

  for (const entry of entries) {
    if (entry?.$set?.lastUpdated) updatedAt = entry.$set.lastUpdated;

    if (entry?.type === 'user') {
      messageCount++;
      if (!title) title = geminiUserText(entry.content);
      if (entry.timestamp && !createdAt) createdAt = entry.timestamp;
      if (entry.timestamp) updatedAt = entry.timestamp;
    }

    if (entry?.type === 'gemini') {
      messageCount++;
      if (entry.timestamp) updatedAt = entry.timestamp;
    }
  }

  if (!createdAt || !updatedAt) {
    const stat = statSync(filePath);
    createdAt ||= stat.birthtime.toISOString();
    updatedAt ||= stat.mtime.toISOString();
  }

  return {
    sessionId,
    cliId: 'gemini',
    title: title ? title.replace(/\n/g, ' ').slice(0, 60) + (title.length > 60 ? '...' : '') : `Session ${sessionId.slice(0, 8)}`,
    cwd,
    createdAt,
    updatedAt,
    messageCount,
    source: 'gemini-list',
  };
}

export function discoverGeminiSessions(): DiscoveredSession[] {
  const tmpDir = getGeminiTmpDir();
  if (!existsSync(tmpDir)) return [];

  const sessions: DiscoveredSession[] = [];
  const projectDirs = readdirSync(tmpDir, { withFileTypes: true });

  for (const dir of projectDirs) {
    if (!dir.isDirectory()) continue;
    const projectDir = join(tmpDir, dir.name);
    const chatsDir = join(projectDir, 'chats');
    if (!existsSync(chatsDir)) continue;

    const cwd = readGeminiProjectRoot(projectDir);
    const files = readdirSync(chatsDir).filter((file) => file.endsWith('.jsonl'));

    for (const file of files) {
      try {
        const session = parseGeminiJsonl(join(chatsDir, file), cwd);
        if (session) sessions.push(session);
      } catch {
        // Skip unreadable or incompatible Gemini session files.
      }
    }
  }

  sessions.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return sessions;
}

export function readGeminiSessionMessages(sessionId: string): SessionMessage[] {
  const tmpDir = getGeminiTmpDir();
  if (!existsSync(tmpDir)) return [];

  const projectDirs = readdirSync(tmpDir, { withFileTypes: true });
  for (const dir of projectDirs) {
    if (!dir.isDirectory()) continue;
    const chatsDir = join(tmpDir, dir.name, 'chats');
    if (!existsSync(chatsDir)) continue;

    const files = readdirSync(chatsDir).filter((file) => file.endsWith('.jsonl'));
    for (const file of files) {
      try {
        const entries = readJsonLines(join(chatsDir, file));
        if (!entries.some((entry) => entry?.sessionId === sessionId)) continue;

        const messages: SessionMessage[] = [];
        for (const entry of entries) {
          if (entry?.type === 'user') {
            const text = geminiUserText(entry.content);
            if (text) messages.push({ role: 'user', content: text, timestamp: entry.timestamp || '' });
          } else if (entry?.type === 'gemini' && typeof entry.content === 'string') {
            const text = entry.content.trim();
            if (text) messages.push({ role: 'assistant', content: text, timestamp: entry.timestamp || '' });
          }
        }
        return messages;
      } catch {
        // Continue searching other files.
      }
    }
  }

  return [];
}

// --- Kimi Code session discovery ---

function getKimiSessionsDir(): string {
  return resolve(homedir(), '.kimi', 'sessions');
}

function getKimiConfigPath(): string {
  return resolve(homedir(), '.kimi', 'kimi.json');
}

function readJsonFile(filePath: string): any | undefined {
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch {
    return undefined;
  }
}

function readKimiSessionCwdMap(): Map<string, string> {
  const map = new Map<string, string>();
  const configPath = getKimiConfigPath();
  if (!existsSync(configPath)) return map;

  const data = readJsonFile(configPath);
  if (!Array.isArray(data?.work_dirs)) return map;

  for (const workDir of data.work_dirs) {
    if (typeof workDir?.last_session_id === 'string' && typeof workDir?.path === 'string') {
      map.set(workDir.last_session_id, workDir.path);
    }
  }
  return map;
}

function kimiMessageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((part: any) => part?.type === 'text' && typeof part.text === 'string')
    .map((part: any) => part.text)
    .join('\n');
}

function isKimiInternalUserText(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.startsWith('<system-reminder>') || trimmed.startsWith('<git-context>');
}

function parseKimiSession(sessionId: string, sessionDir: string, cwd: string): DiscoveredSession | null {
  const contextPath = join(sessionDir, 'context.jsonl');
  if (!existsSync(contextPath)) return null;

  const state = readJsonFile(join(sessionDir, 'state.json'));
  const entries = readJsonLines(contextPath);
  const stat = statSync(contextPath);
  let title = typeof state?.custom_title === 'string' ? state.custom_title : '';
  if (isKimiInternalUserText(title)) title = '';
  let messageCount = 0;

  for (const entry of entries) {
    if (entry?.role === 'user') {
      const text = kimiMessageText(entry.content);
      if (isKimiInternalUserText(text)) continue;
      messageCount++;
      if (!title) title = text;
    } else if (entry?.role === 'assistant') {
      const text = kimiMessageText(entry.content);
      if (text) messageCount++;
    }
  }

  return {
    sessionId,
    cliId: 'kimi',
    title: title ? title.replace(/\n/g, ' ').slice(0, 60) + (title.length > 60 ? '...' : '') : `Session ${sessionId.slice(0, 8)}`,
    cwd,
    createdAt: stat.birthtime.toISOString(),
    updatedAt: stat.mtime.toISOString(),
    messageCount,
    source: 'kimi-session',
  };
}

export function discoverKimiSessions(): DiscoveredSession[] {
  const sessionsDir = getKimiSessionsDir();
  if (!existsSync(sessionsDir)) return [];

  const cwdBySession = readKimiSessionCwdMap();
  const sessions: DiscoveredSession[] = [];
  const workDirs = readdirSync(sessionsDir, { withFileTypes: true });

  for (const workDir of workDirs) {
    if (!workDir.isDirectory()) continue;
    const workDirPath = join(sessionsDir, workDir.name);
    const sessionDirs = readdirSync(workDirPath, { withFileTypes: true });

    for (const sessionDir of sessionDirs) {
      if (!sessionDir.isDirectory()) continue;
      if (!/^[0-9a-f-]{36}$/.test(sessionDir.name)) continue;

      try {
        const session = parseKimiSession(
          sessionDir.name,
          join(workDirPath, sessionDir.name),
          cwdBySession.get(sessionDir.name) || '',
        );
        if (session) sessions.push(session);
      } catch {
        // Skip unreadable or incompatible Kimi session directories.
      }
    }
  }

  sessions.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return sessions;
}

export function readKimiSessionMessages(sessionId: string): SessionMessage[] {
  const sessionsDir = getKimiSessionsDir();
  if (!existsSync(sessionsDir)) return [];

  const workDirs = readdirSync(sessionsDir, { withFileTypes: true });
  for (const workDir of workDirs) {
    if (!workDir.isDirectory()) continue;
    const sessionDir = join(sessionsDir, workDir.name, sessionId);
    const contextPath = join(sessionDir, 'context.jsonl');
    if (!existsSync(contextPath)) continue;

    try {
      const entries = readJsonLines(contextPath);
      const messages: SessionMessage[] = [];
      for (const entry of entries) {
        if (entry?.role === 'user') {
          const text = kimiMessageText(entry.content);
          if (text && !isKimiInternalUserText(text)) messages.push({ role: 'user', content: text, timestamp: '' });
        } else if (entry?.role === 'assistant') {
          const text = kimiMessageText(entry.content);
          if (text) messages.push({ role: 'assistant', content: text, timestamp: '' });
        }
      }
      return messages;
    } catch {
      // Continue searching other work dirs.
    }
  }

  return [];
}

// --- Unified discovery ---

export function discoverAllSessions(cliId?: string): DiscoveredSession[] {
  const sessions: DiscoveredSession[] = [];

  if (!cliId || cliId === 'claude') {
    sessions.push(...discoverClaudeSessions());
  }
  if (!cliId || cliId === 'gemini') {
    sessions.push(...discoverGeminiSessions());
  }
  if (!cliId || cliId === 'kimi') {
    sessions.push(...discoverKimiSessions());
  }

  sessions.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return sessions;
}

export function getSessionMessages(cliId: string, sessionId: string): SessionMessage[] {
  if (cliId === 'claude') {
    return readClaudeSessionMessages(sessionId);
  }
  if (cliId === 'gemini') {
    return readGeminiSessionMessages(sessionId);
  }
  if (cliId === 'kimi') {
    return readKimiSessionMessages(sessionId);
  }
  return [];
}
