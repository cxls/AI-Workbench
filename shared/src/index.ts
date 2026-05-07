// CLI adapter types
export interface CliConfig {
  id: string;
  name: string;
  command: string;
  enabled: boolean;
  imageRefPrefix: string;
  defaultArgs: string[];
  supportsInteractiveSession: boolean;
  builtin?: boolean;
}

export interface CliUpsertRequest {
  id?: string;
  name?: string;
  command?: string;
  enabled?: boolean;
  imageRefPrefix?: string;
  defaultArgs?: string[];
}

// Image types
export interface UploadedImage {
  id: string;
  originalName: string;
  filePath: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

// Session types (discovered from CLI storage)
export interface DiscoveredSession {
  sessionId: string;
  cliId: string;
  title: string;
  cwd: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  source: 'claude-jsonl' | 'gemini-list' | 'kimi-session' | 'local';
}

export interface SessionMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

// API request/response types
export interface CreateSessionRequest {
  cliId: string;
  cwd?: string;
  title?: string;
}

export interface SendMessageRequest {
  text: string;
  imageIds: string[];
}

export interface SendMessageResponse {
  command: string;
  output: string;
  exitCode: number;
  nativeSessionId?: string;
}

export interface UploadImageResponse {
  image: UploadedImage;
}

export interface CliTestResult {
  cliId: string;
  available: boolean;
  version?: string;
  error?: string;
}

// App config
export interface AppConfig {
  clis: Record<string, CliConfig>;
  uploadDir: string;
  port: number;
}

// Chat session types (managed by ai-manager-web)
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageIds?: string[];
  command?: string;
  exitCode?: number;
  createdAt: string;
}

export interface ChatSession {
  id: string;
  cliId: string;
  cwd: string;
  title: string;
  projectId?: string;
  mode: 'oneshot' | 'context';
  source?: 'local' | 'claude-jsonl' | 'gemini-list' | 'kimi-session';
  sourceSessionId?: string;
  nativeSessionId?: string;
  nativeSessionMode?: 'claude-resume' | 'gemini-resume' | 'kimi-resume';
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

// Project types
export interface ProjectConfig {
  id: string;
  name: string;
  path: string;
  defaultCliId?: string;
  lastUsedAt: string;
  createdAt: string;
}
