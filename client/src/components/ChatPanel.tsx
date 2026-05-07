import { useState, useRef, useCallback, useEffect } from 'react';
import type { ChatSession, ChatMessage, UploadedImage } from '@shared';
import { fetchChat, sendChatMessage, uploadImage } from '../api';

interface Props {
  chatId: string;
}

export function ChatPanel({ chatId }: Props) {
  const [session, setSession] = useState<ChatSession | null>(null);
  const [text, setText] = useState('');
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Streaming state
  const [streamOutput, setStreamOutput] = useState('');
  const [streamCommand, setStreamCommand] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setSession(null);
    setError(null);
    setStreamOutput('');
    fetchChat(chatId).then(setSession).catch((e) => setError(e.message));
  }, [chatId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.messages.length, streamOutput]);

  const handleSend = useCallback(async () => {
    if ((!text.trim() && images.length === 0) || sending) return;
    setSending(true);
    setError(null);
    setStreamOutput('');
    setStreamCommand('');

    const imageIds = images.map((img) => img.id);
    const sendText = text;
    setText('');
    setImages([]);

    try {
      const result = await sendChatMessage(
        chatId,
        sendText,
        imageIds,
        // onChunk
        (type, data) => {
          setStreamOutput((prev) => prev + data);
        },
        // onUserMessage - add to local session immediately
        (userMsg) => {
          setSession((prev) =>
            prev ? { ...prev, messages: [...prev.messages, userMsg] } : prev,
          );
        },
      );

      // Refresh session to get persisted messages
      const updated = await fetchChat(chatId);
      setSession(updated);
      setStreamOutput('');
      setStreamCommand('');
    } catch (e: any) {
      setError(e.message);
      setText(sendText);
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  }, [text, images, chatId, sending]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend],
  );

  const handlePaste = useCallback(async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items);
    const files = items
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter(Boolean) as File[];
    if (files.length > 0) {
      e.preventDefault();
      for (const file of files) {
        try {
          const image = await uploadImage(file);
          setImages((prev) => [...prev, image]);
        } catch (err: any) {
          setError(err.message);
        }
      }
    }
  }, []);

  const handleRemoveImage = useCallback((id: string) => {
    setImages((prev) => prev.filter((img) => img.id !== id));
  }, []);

  if (!session && !error) {
    return <div className="chat-loading">加载会话中...</div>;
  }

  if (error && !session) {
    return <div className="app-error">{error}</div>;
  }

  return (
    <div className="chat-panel">
      <div className="chat-messages">
        {session?.messages.length === 0 && !sending && (
          <div className="chat-empty">
            开始对话吧。输入 Prompt，粘贴图片，然后发送。
          </div>
        )}

        {session?.messages.map((msg) => (
          <ChatBubble key={msg.id} message={msg} />
        ))}

        {/* Streaming bubble */}
        {sending && streamOutput && (
          <div className="chat-msg chat-msg-assistant">
            <div className="chat-bubble chat-bubble-assistant">
              <div className="chat-bubble-text">{streamOutput}</div>
              <span className="chat-cursor" />
            </div>
          </div>
        )}

        {/* Waiting indicator */}
        {sending && !streamOutput && (
          <div className="chat-msg chat-msg-assistant">
            <div className="chat-bubble chat-bubble-assistant">
              <div className="chat-sending">
                <span className="spinner" />
                <span>执行中...</span>
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {error && <div className="app-error chat-error">{error}</div>}

      <div className="chat-input-area">
        <div className="chat-input-container">
          {images.length > 0 && (
            <div className="chat-images-preview">
              {images.map((img) => (
                <div key={img.id} className="chat-image-thumb">
                  <img src={`/api/images/${img.id}`} alt={img.originalName} />
                  <button className="chat-image-remove" onClick={() => handleRemoveImage(img.id)}>
                    x
                  </button>
                </div>
              ))}
            </div>
          )}

          <textarea
            ref={textareaRef}
            className="chat-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder="输入 Prompt... (Ctrl+Enter 发送，Ctrl+V 粘贴图片)"
            disabled={sending}
            rows={1}
          />
          
          <div className="chat-input-actions">
            <div />
            <button
              className="btn btn-primary chat-send-btn"
              onClick={handleSend}
              disabled={sending || (!text.trim() && images.length === 0)}
            >
              {sending ? '...' : '发送'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ChatBubble({ message: msg }: { message: ChatMessage }) {
  const text = msg.text.trim();

  if (!text && !msg.imageIds?.length && !msg.command) {
    return null;
  }

  return (
    <div className={`chat-msg chat-msg-${msg.role}`}>
      <div className={`chat-bubble chat-bubble-${msg.role}`}>
        {msg.imageIds && msg.imageIds.length > 0 && (
          <div className="chat-bubble-images">
            {msg.imageIds.map((id) => (
              <img key={id} src={`/api/images/${id}`} alt="" className="chat-bubble-img" />
            ))}
          </div>
        )}
        {text && <div className="chat-bubble-text">{msg.text}</div>}
        {msg.command && (
          <div className="chat-bubble-command">$ {msg.command}</div>
        )}
        <div className="chat-bubble-time">
          {new Date(msg.createdAt).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      </div>
    </div>
  );
}
