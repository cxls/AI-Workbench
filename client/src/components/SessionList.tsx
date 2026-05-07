import { useState, useCallback, useEffect } from 'react';
import type { DiscoveredSession, ChatSession } from '@shared';
import { fetchSessions, fetchChats } from '../api';

interface Props {
  selectedCli?: string;
  activeChatId?: string;
  onOpenChat: (chatId: string) => void;
  onNewChat: () => void;
  onResumeSession: (session: DiscoveredSession) => void;
}

export function SessionList({
  selectedCli,
  activeChatId,
  onOpenChat,
  onNewChat,
  onResumeSession,
}: Props) {
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [discovered, setDiscovered] = useState<DiscoveredSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [showDiscovered, setShowDiscovered] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [chatList, sessionList] = await Promise.all([
        fetchChats(),
        fetchSessions(selectedCli),
      ]);
      setChats(chatList);
      setDiscovered(sessionList);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [selectedCli]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function formatTime(iso: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);
    if (diffMins < 1) return '刚刚';
    if (diffMins < 60) return `${diffMins} 分钟前`;
    if (diffHours < 24) return `${diffHours} 小时前`;
    if (diffDays < 7) return `${diffDays} 天前`;
    return d.toLocaleDateString('zh-CN');
  }

  function getCliLabel(cliId: string): string {
    switch (cliId) {
      case 'claude': return 'Claude';
      case 'gemini': return 'Gemini';
      case 'kimi': return 'Kimi';
      default: return cliId;
    }
  }

  function formatProjectPath(cwd: string): string {
    if (!cwd) return '';
    const normalized = cwd.replace(/\\/g, '/').replace(/\/+$/, '');
    return normalized.split('/').pop() || cwd;
  }

  return (
    <div className="session-list">
      <div className="session-list-header">
        <h3 className="session-list-title">会话</h3>
        <div className="session-list-actions">
          <button className="btn btn-primary btn-sm" onClick={onNewChat} title="新建会话">
            +
          </button>
          <button className="btn btn-secondary btn-sm" onClick={loadAll} disabled={loading} title="刷新">
            {loading ? '...' : '↻'}
          </button>
        </div>
      </div>

      <div className="session-items-container">
        {/* Chat sessions */}
        <div className="session-section">
          <div className="session-section-label">我的会话</div>
          {chats.length === 0 && (
            <div className="session-empty">暂无会话</div>
          )}
          {chats.map((chat) => (
            <div
              key={chat.id}
              className={`session-item ${activeChatId === chat.id ? 'active' : ''}`}
              onClick={() => onOpenChat(chat.id)}
            >
              <div className="session-item-header">
                <span className={`cli-badge-mini cli-${chat.cliId}`}>
                  {getCliLabel(chat.cliId)}
                </span>
                <span className="session-item-time">{formatTime(chat.updatedAt)}</span>
              </div>
              <div className="session-item-title">{chat.title}</div>
              <div className="session-item-meta">
                <span>{chat.messages.length} 消息</span>
                {chat.cwd && <span className="session-item-cwd">{formatProjectPath(chat.cwd)}</span>}
              </div>
            </div>
          ))}
        </div>

        {/* Discovered sessions from CLI storage */}
        <div className="session-section">
          <div
            className="session-section-label session-section-toggle"
            onClick={() => setShowDiscovered(!showDiscovered)}
          >
            <span>{showDiscovered ? '▾' : '▸'}</span>
            <span>CLI 历史记录</span>
          </div>
          {showDiscovered && (
            <>
              {discovered.length === 0 && (
                <div className="session-empty">未发现历史会话</div>
              )}
              {discovered.slice(0, 20).map((s) => (
                <div
                  key={s.sessionId}
                  className="session-item"
                  onClick={() => onResumeSession(s)}
                >
                  <div className="session-item-header">
                    <span className={`cli-badge-mini cli-${s.cliId}`}>
                      {getCliLabel(s.cliId)}
                    </span>
                    <span className="session-item-time">{formatTime(s.updatedAt)}</span>
                  </div>
                  <div className="session-item-title">{s.title}</div>
                  <div className="session-item-meta">
                    <span>{s.messageCount} 消息</span>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
