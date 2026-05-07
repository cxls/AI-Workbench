import { useCallback, useEffect, useRef, useState } from 'react';

interface Props {
  onUpload: (files: File[]) => void;
}

export function ImageDropZone({ onUpload }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const files = Array.from(e.dataTransfer.files).filter((f) =>
        f.type.startsWith('image/'),
      );
      if (files.length > 0) onUpload(files);
    },
    [onUpload],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragOver(false);
  }, []);

  const handleClick = useCallback(() => {
    inputRef.current?.click();
  }, []);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files || []);
      if (files.length > 0) onUpload(files);
      e.target.value = '';
    },
    [onUpload],
  );

  const uploadImagesFromClipboard = useCallback(
    (clipboardData: DataTransfer | null) => {
      if (!clipboardData) return false;

      const items = Array.from(clipboardData.items);
      const files = items
        .filter((item) => item.type.startsWith('image/'))
        .map((item) => item.getAsFile())
        .filter(Boolean) as File[];
      if (files.length > 0) {
        onUpload(files);
        return true;
      }
      return false;
    },
    [onUpload],
  );

  useEffect(() => {
    const handleWindowPaste = (e: ClipboardEvent) => {
      if (uploadImagesFromClipboard(e.clipboardData)) {
        e.preventDefault();
      }
    };

    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [uploadImagesFromClipboard]);

  return (
    <div
      className={`drop-zone ${dragOver ? 'drag-over' : ''}`}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onClick={handleClick}
      tabIndex={0}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleChange}
        style={{ display: 'none' }}
      />
      <div className="drop-zone-text">
        拖拽图片到此处，或 <strong>粘贴</strong>（Ctrl+V）截图，或点击选择文件
      </div>
    </div>
  );
}
