import { useState, useCallback } from 'react';
import { createCli } from '../api';

interface Props {
  onClose: () => void;
  onAdded: () => void;
}

export function AddCliModal({ onClose, onAdded }: Props) {
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');
  const [imageRefPrefix, setImageRefPrefix] = useState('@');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!name.trim() || !command.trim()) {
        setError('名称和命令不能为空');
        return;
      }
      setLoading(true);
      setError(null);
      try {
        await createCli({
          name: name.trim(),
          command: command.trim(),
          imageRefPrefix: imageRefPrefix || '@',
        });
        onAdded();
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    },
    [name, command, imageRefPrefix, onAdded],
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>添加自定义 CLI</h3>
          <button className="modal-close" onClick={onClose}>
            x
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          {error && <div className="app-error">{error}</div>}

          <div className="form-group">
            <label>名称</label>
            <input
              className="form-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：My CLI"
              autoFocus
            />
          </div>

          <div className="form-group">
            <label>命令</label>
            <input
              className="form-input mono"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="例如：mycli 或 /usr/local/bin/mycli"
            />
          </div>

          <div className="form-group">
            <label>图片引用前缀</label>
            <input
              className="form-input mono"
              value={imageRefPrefix}
              onChange={(e) => setImageRefPrefix(e.target.value)}
              placeholder="@ 或 --image "
            />
            <span className="form-hint">
              发送图片时，路径前会加此前缀，如 {imageRefPrefix}path/to/image.png
            </span>
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
            >
              取消
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading}
            >
              {loading ? '添加中...' : '添加'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
