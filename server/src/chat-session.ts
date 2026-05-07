import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, unlinkSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { nanoid } from 'nanoid';
import { getDataDir, getDefaultWorkspaceDir } from './config.js';
import type { ChatSession, ChatMessage } from '@shared';

function getSessionsDir(): string {
  return join(getDataDir(), 'sessions');
}

function ensureSessionsDir(): void {
  const sessionsDir = getSessionsDir();
  if (!existsSync(sessionsDir)) {
    mkdirSync(sessionsDir, { recursive: true });
  }
}

function sessionPath(id: string): string {
  return join(getSessionsDir(), `${id}.json`);
}

function isDirectory(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function normalizeCwd(cwd?: string): string {
  if (!cwd) return getDefaultWorkspaceDir();
  if (isDirectory(cwd)) return cwd;
  throw new Error(`Invalid cwd: ${cwd}`);
}

export function isValidCwd(cwd: string): boolean {
  return isDirectory(cwd);
}

export function createChatSession(opts: {
  cliId: string;
  cwd?: string;
  title?: string;
  projectId?: string;
  source?: 'local' | 'claude-jsonl' | 'gemini-list' | 'kimi-session';
  sourceSessionId?: string;
  nativeSessionId?: string;
  nativeSessionMode?: 'claude-resume' | 'gemini-resume' | 'kimi-resume';
}): ChatSession {
  ensureSessionsDir();
  const id = nanoid(16);
  const session: ChatSession = {
    id,
    cliId: opts.cliId,
    cwd: normalizeCwd(opts.cwd),
    title: opts.title || '新会话',
    projectId: opts.projectId,
    mode: 'context',
    source: opts.source || 'local',
    sourceSessionId: opts.sourceSessionId,
    nativeSessionId: opts.nativeSessionId,
    nativeSessionMode: opts.nativeSessionMode,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messages: [],
  };
  writeFileSync(sessionPath(id), JSON.stringify(session, null, 2));
  return session;
}

export function setNativeSession(
  sessionId: string,
  nativeSessionId: string,
  nativeSessionMode: 'claude-resume' | 'gemini-resume' | 'kimi-resume',
): void {
  const session = getChatSession(sessionId);
  if (!session) return;
  session.nativeSessionId = nativeSessionId;
  session.nativeSessionMode = nativeSessionMode;
  session.updatedAt = new Date().toISOString();
  writeFileSync(sessionPath(sessionId), JSON.stringify(session, null, 2));
}

export function importMessages(
  sessionId: string,
  messages: { role: 'user' | 'assistant'; text: string; createdAt?: string }[],
): void {
  const session = getChatSession(sessionId);
  if (!session) return;

  for (const msg of messages) {
    session.messages.push({
      id: nanoid(12),
      role: msg.role,
      text: msg.text,
      createdAt: msg.createdAt || new Date().toISOString(),
    });
  }

  session.updatedAt = new Date().toISOString();
  writeFileSync(sessionPath(sessionId), JSON.stringify(session, null, 2));
}

export function getChatSession(id: string): ChatSession | undefined {
  const path = sessionPath(id);
  if (!existsSync(path)) return undefined;
  return JSON.parse(readFileSync(path, 'utf-8'));
}

export function listChatSessions(): ChatSession[] {
  ensureSessionsDir();
  const sessionsDir = getSessionsDir();
  const files = readdirSync(sessionsDir).filter((f) => f.endsWith('.json'));
  const sessions: ChatSession[] = [];
  for (const file of files) {
    try {
      const session: ChatSession = JSON.parse(readFileSync(join(sessionsDir, file), 'utf-8'));
      sessions.push(session);
    } catch {
      // Skip corrupt files
    }
  }
  sessions.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return sessions;
}

export function deleteChatSession(id: string): boolean {
  const path = sessionPath(id);
  if (!existsSync(path)) return false;
  unlinkSync(path);
  return true;
}

export function appendChatMessage(
  sessionId: string,
  msg: { role: 'user' | 'assistant'; text: string; imageIds?: string[]; command?: string; exitCode?: number },
): ChatMessage {
  const session = getChatSession(sessionId);
  if (!session) throw new Error(`Session not found: ${sessionId}`);

  const message: ChatMessage = {
    id: nanoid(12),
    role: msg.role,
    text: msg.text,
    imageIds: msg.imageIds,
    command: msg.command,
    exitCode: msg.exitCode,
    createdAt: new Date().toISOString(),
  };

  session.messages.push(message);
  session.updatedAt = new Date().toISOString();

  // Auto-generate title from first user message
  if (msg.role === 'user' && session.messages.filter((m) => m.role === 'user').length === 1) {
    session.title = msg.text.replace(/\n/g, ' ').slice(0, 40) || '新会话';
  }

  writeFileSync(sessionPath(sessionId), JSON.stringify(session, null, 2));
  return message;
}
