import { useCallback, useRef } from 'react';
import type { UploadedImage } from '@shared';

interface Props {
  text: string;
  onTextChange: (text: string) => void;
  images: UploadedImage[];
  onRemoveImage: (id: string) => void;
  onSend: () => void;
  onCopy: () => void;
  loading: boolean;
}

export function PromptComposer({
  text,
  onTextChange,
  images,
  onRemoveImage,
  onSend,
  onCopy,
  loading,
}: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        onSend();
      }
    },
    [onSend],
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const items = Array.from(e.clipboardData.items);
      const files = items
        .filter((item) => item.type.startsWith('image/'))
        .map((item) => item.getAsFile())
        .filter(Boolean) as File[];
      if (files.length > 0) {
        // Let the parent handle image upload through ImageDropZone
        // This is just a fallback for paste in textarea
      }
    },
    [],
  );

  return (
    <div className="chat-input-container animate-slide-up">
      {images.length > 0 && (
        <div className="chat-images-preview">
          {images.map((img) => (
            <div key={img.id} className="chat-image-thumb">
              <img src={`/api/images/${img.id}`} alt={img.originalName} />
              <button
                className="chat-image-remove"
                onClick={() => onRemoveImage(img.id)}
                title="移除"
              >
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
        onChange={(e) => onTextChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        placeholder="输入 Prompt... (Ctrl+Enter 发送)"
        disabled={loading}
      />

      <div className="chat-input-actions">
        <button className="btn btn-secondary" onClick={onCopy}>
          复制 Prompt
        </button>
        <button
          className="btn btn-primary"
          onClick={onSend}
          disabled={loading || (!text.trim() && images.length === 0)}
        >
          {loading ? (
            <span className="loading">
              <span className="spinner" />
              执行中...
            </span>
          ) : (
            '发送'
          )}
        </button>
      </div>
    </div>
  );
}
