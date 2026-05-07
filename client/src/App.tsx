import { useState, useCallback, useEffect } from 'react';
import type { CliConfig, UploadedImage, SendMessageResponse, DiscoveredSession } from '@shared';
import { fetchClis, uploadImage, executeCommand, createChat, importChatMessages } from './api';
import { ImageDropZone } from './components/ImageDropZone';
import { PromptComposer } from './components/PromptComposer';
import { OutputPanel } from './components/OutputPanel';
import { CliSelector } from './components/CliSelector';
import { CliManager } from './components/CliManager';
import { AddCliModal } from './components/AddCliModal';
import { NewChatModal } from './components/NewChatModal';
import { SessionList } from './components/SessionList';
import { ChatPanel } from './components/ChatPanel';
import './App.css';

type ViewMode = 'workspace' | 'settings';

export default function App() {
  const [clis, setClis] = useState<CliConfig[]>([]);
  const [selectedCli, setSelectedCli] = useState<string>('claude');
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [text, setText] = useState('');
  const [result, setResult] = useState<SendMessageResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('workspace');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  // Active chat session
  const [activeChatId, setActiveChatId] = useState<string | null>(null);

  const loadClis = useCallback(() => {
    fetchClis()
      .then((list) => {
        setClis(list);
        if (!list.find((c) => c.id === selectedCli && c.enabled)) {
          const first = list.find((c) => c.enabled);
          if (first) setSelectedCli(first.id);
        }
      })
      .catch(() => setClis([]));
  }, [selectedCli]);

  useEffect(() => {
    loadClis();
  }, []);

  // One-shot image upload
  const handleImageUpload = useCallback(async (files: File[]) => {
    for (const file of files) {
      try {
        const image = await uploadImage(file);
        setImages((prev) => [...prev, image]);
      } catch (e: any) {
        setError(e.message);
      }
    }
  }, []);

  const handleRemoveImage = useCallback((id: string) => {
    setImages((prev) => prev.filter((img) => img.id !== id));
  }, []);

  // One-shot execute (no chat session)
  const handleSend = useCallback(async () => {
    if (!text.trim() && images.length === 0) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await executeCommand({
        cliId: selectedCli,
        text: text.trim(),
        imageIds: images.map((img) => img.id),
      });
      setResult(res);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [text, images, selectedCli]);

  const handleCopyPrompt = useCallback(() => {
    const adapter = clis.find((c) => c.id === selectedCli);
    if (!adapter) return;
    const parts: string[] = [];
    if (text.trim()) parts.push(text.trim());
    for (const img of images) {
      parts.push(`${adapter.imageRefPrefix}${img.filePath}`);
    }
    navigator.clipboard.writeText(parts.join(' '));
  }, [text, images, clis, selectedCli]);

  // Open an existing chat
  const handleOpenChat = useCallback((chatId: string) => {
    setActiveChatId(chatId);
    setViewMode('workspace');
  }, []);

  const handleGoHome = useCallback(() => {
    setActiveChatId(null);
    setViewMode('workspace');
  }, []);

  // Resume a discovered CLI session → create a new chat with that context
  const handleResumeSession = useCallback(
    async (session: DiscoveredSession) => {
      try {
        const chat = await createChat({
          cliId: session.cliId,
          cwd: session.cwd || undefined,
          title: session.title,
          source: session.source === 'claude-jsonl' ? 'claude-jsonl' : session.source === 'gemini-list' ? 'gemini-list' : 'local',
          sourceSessionId: session.sessionId,
        });

        // Import CLI history messages
        try {
          await importChatMessages(chat.id, session.cliId, session.sessionId);
        } catch {
          // Import is best-effort, continue even if it fails
        }

        setActiveChatId(chat.id);
        setViewMode('workspace');
      } catch (e: any) {
        setError(e.message);
      }
    },
    [],
  );

  // Create a new chat - open modal
  const handleNewChat = useCallback(() => {
    setShowNewChatModal(true);
  }, []);

  const handleChatCreated = useCallback((chatId: string) => {
    setShowNewChatModal(false);
    setActiveChatId(chatId);
    setViewMode('workspace');
  }, []);

  const toggleSettings = useCallback(() => {
    setViewMode((prev) => (prev === 'settings' ? 'workspace' : 'settings'));
  }, []);

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-left">
          <h1 className="app-title">AI Workbench</h1>
          <button
            className={`btn-icon ${showSidebar ? 'active' : ''}`}
            onClick={() => setShowSidebar(!showSidebar)}
            title="会话列表"
          >
            ☰
          </button>
          {(activeChatId || viewMode === 'settings') && (
            <button
              className="btn-icon"
              onClick={handleGoHome}
              title="返回工作台"
            >
              🏠
            </button>
          )}
        </div>
        <div className="app-header-right">
          <CliSelector
            clis={clis}
            selected={selectedCli}
            onChange={setSelectedCli}
          />
          <button
            className={`btn-icon ${viewMode === 'settings' ? 'active' : ''}`}
            onClick={toggleSettings}
            title="CLI 管理"
          >
            ⚙
          </button>
        </div>
      </header>

      <main className="app-main">
        {/* Sidebar */}
        {showSidebar && viewMode === 'workspace' && (
          <aside className="app-sidebar">
            <SessionList
              selectedCli={selectedCli}
              activeChatId={activeChatId || undefined}
              onOpenChat={handleOpenChat}
              onNewChat={handleNewChat}
              onResumeSession={handleResumeSession}
            />
          </aside>
        )}

        {/* Main content */}
        <div className="app-content">
          {viewMode === 'settings' ? (
            <div className="app-settings">
              <CliManager
                clis={clis}
                onChanged={loadClis}
                onAddClick={() => setShowAddModal(true)}
              />
            </div>
          ) : activeChatId ? (
            <ChatPanel key={activeChatId} chatId={activeChatId} />
          ) : (
            <div className="app-workspace">
              <ImageDropZone onUpload={handleImageUpload} />
              <PromptComposer
                text={text}
                onTextChange={setText}
                images={images}
                onRemoveImage={handleRemoveImage}
                onSend={handleSend}
                onCopy={handleCopyPrompt}
                loading={loading}
              />
              {error && <div className="app-error">{error}</div>}
              <OutputPanel result={result} />
            </div>
          )}
        </div>
      </main>

      {showAddModal && (
        <AddCliModal
          onClose={() => setShowAddModal(false)}
          onAdded={() => {
            setShowAddModal(false);
            loadClis();
          }}
        />
      )}

      {showNewChatModal && (
        <NewChatModal
          clis={clis}
          selectedCli={selectedCli}
          onClose={() => setShowNewChatModal(false)}
          onCreated={handleChatCreated}
        />
      )}
    </div>
  );
}
