import type {
  AppConfig,
  CliConfig,
  CliUpsertRequest,
  UploadedImage,
  UploadImageResponse,
  SendMessageResponse,
  CliTestResult,
  DiscoveredSession,
  SessionMessage,
  ChatSession,
  ChatMessage,
  ProjectConfig,
} from '@shared';

const BASE = '/api';

export async function fetchConfig(): Promise<AppConfig> {
  const res = await fetch(`${BASE}/config`);
  return res.json();
}

export async function fetchClis(): Promise<CliConfig[]> {
  const res = await fetch(`${BASE}/clis`);
  return res.json();
}

export async function testCli(cliId: string): Promise<CliTestResult> {
  const res = await fetch(`${BASE}/clis/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cliId }),
  });
  return res.json();
}

export async function uploadImage(file: File): Promise<UploadedImage> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${BASE}/images/upload`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Upload failed');
  }
  const data: UploadImageResponse = await res.json();
  return data.image;
}

export async function updateCli(id: string, data: CliUpsertRequest): Promise<AppConfig> {
  const res = await fetch(`${BASE}/clis/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Update failed');
  }
  return res.json();
}

export async function createCli(data: CliUpsertRequest): Promise<AppConfig> {
  const res = await fetch(`${BASE}/clis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Create failed');
  }
  return res.json();
}

export async function deleteCli(id: string): Promise<void> {
  const res = await fetch(`${BASE}/clis/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Delete failed');
  }
}

export async function executeCommand(params: {
  cliId: string;
  text: string;
  imageIds: string[];
  cwd?: string;
}): Promise<SendMessageResponse> {
  const res = await fetch(`${BASE}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Execution failed');
  }
  return res.json();
}

// Discovered sessions (from CLI native storage)
export async function fetchSessions(cliId?: string): Promise<DiscoveredSession[]> {
  const params = cliId ? `?cliId=${cliId}` : '';
  const res = await fetch(`${BASE}/sessions${params}`);
  return res.json();
}

export async function fetchSessionMessages(
  cliId: string,
  sessionId: string,
): Promise<SessionMessage[]> {
  const res = await fetch(`${BASE}/sessions/${cliId}/${sessionId}/messages`);
  return res.json();
}

// Chat sessions
export async function fetchChats(): Promise<ChatSession[]> {
  const res = await fetch(`${BASE}/chats`);
  return res.json();
}

export async function createChat(opts: {
  cliId: string;
  cwd?: string;
  title?: string;
  projectId?: string;
  source?: 'local' | 'claude-jsonl' | 'gemini-list';
  sourceSessionId?: string;
}): Promise<ChatSession> {
  const res = await fetch(`${BASE}/chats`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Failed to create chat');
  }
  return res.json();
}

export async function fetchChat(id: string): Promise<ChatSession> {
  const res = await fetch(`${BASE}/chats/${id}`);
  if (!res.ok) throw new Error('Chat not found');
  return res.json();
}

export async function deleteChat(id: string): Promise<void> {
  const res = await fetch(`${BASE}/chats/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Delete failed');
  }
}

export async function importChatMessages(
  chatId: string,
  cliId: string,
  sessionId: string,
): Promise<{ imported: number }> {
  const res = await fetch(`${BASE}/chats/${chatId}/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cliId, sessionId }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Import failed');
  }
  return res.json();
}

export async function sendChatMessage(
  chatId: string,
  text: string,
  imageIds: string[] = [],
  onChunk?: (type: 'stdout' | 'stderr', data: string) => void,
  onUserMessage?: (msg: ChatMessage) => void,
): Promise<{ assistantMessage: ChatMessage; command: string; exitCode: number }> {
  const res = await fetch(`${BASE}/chats/${chatId}/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, imageIds }),
  });

  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ error: 'Send failed' }));
    throw new Error(err.error || 'Send failed');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  return new Promise((resolve, reject) => {
    function processEvents(text: string) {
      const lines = text.split('\n');
      let currentEvent = '';

      for (const line of lines) {
        if (line.startsWith('event: ')) {
          currentEvent = line.slice(7).trim();
        } else if (line.startsWith('data: ')) {
          const data = JSON.parse(line.slice(6));
          if (currentEvent === 'userMessage' && onUserMessage) {
            onUserMessage(data);
          } else if (currentEvent === 'chunk' && onChunk) {
            onChunk(data.type, data.data);
          } else if (currentEvent === 'done') {
            resolve(data);
            return;
          }
        }
      }
    }

    async function pump() {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          // Process complete SSE events (separated by double newline)
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const part of parts) {
            if (part.trim()) processEvents(part);
          }
        }
      } catch (e: any) {
        reject(e);
      }
    }

    pump();
  });
}

// Projects
export async function fetchProjects(): Promise<ProjectConfig[]> {
  const res = await fetch(`${BASE}/projects`);
  return res.json();
}

export async function addProject(opts: {
  name?: string;
  path: string;
  defaultCliId?: string;
}): Promise<ProjectConfig> {
  const res = await fetch(`${BASE}/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Failed to add project');
  }
  return res.json();
}

export async function validateProjectPath(path: string): Promise<{ valid: boolean; error?: string }> {
  const res = await fetch(`${BASE}/projects/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  });
  return res.json();
}
