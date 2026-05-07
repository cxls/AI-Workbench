import { useState, useCallback, useEffect } from 'react';
import type { CliConfig, ProjectConfig } from '@shared';
import { fetchProjects, addProject, createChat } from '../api';

interface Props {
  clis: CliConfig[];
  selectedCli: string;
  onClose: () => void;
  onCreated: (chatId: string) => void;
}

export function NewChatModal({ clis, selectedCli, onClose, onCreated }: Props) {
  const [cliId, setCliId] = useState(selectedCli);
  const [projects, setProjects] = useState<ProjectConfig[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [customPath, setCustomPath] = useState('');
  const [useCustomPath, setUseCustomPath] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchProjects().then(setProjects).catch(() => {});
  }, []);

  const enabledClis = clis.filter((c) => c.enabled);

  const handleCreate = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      let projectId: string | undefined;
      let cwd: string | undefined;

      if (useCustomPath) {
        if (!customPath.trim()) {
          setError('请输入项目目录路径');
          setLoading(false);
          return;
        }
        // Save as project
        const project = await addProject({ path: customPath.trim(), defaultCliId: cliId });
        projectId = project.id;
        cwd = project.path;
      } else if (selectedProjectId) {
        projectId = selectedProjectId;
      }

      const chat = await createChat({ cliId, projectId, cwd });
      onCreated(chat.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [cliId, selectedProjectId, useCustomPath, customPath, onCreated]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>新建会话</h3>
          <button className="modal-close" onClick={onClose}>x</button>
        </div>

        <div className="modal-body">
          {error && <div className="app-error">{error}</div>}

          {/* CLI selector */}
          <div className="form-group">
            <label>CLI 工具</label>
            <div className="new-chat-cli-list">
              {enabledClis.map((cli) => (
                <button
                  key={cli.id}
                  className={`new-chat-cli-option ${cliId === cli.id ? 'active' : ''}`}
                  onClick={() => setCliId(cli.id)}
                >
                  {cli.name}
                </button>
              ))}
            </div>
          </div>

          {/* Project selector */}
          <div className="form-group">
            <label>项目目录</label>

            {projects.length > 0 && !useCustomPath && (
              <div className="new-chat-project-list">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className={`new-chat-project-item ${selectedProjectId === p.id ? 'active' : ''}`}
                    onClick={() => setSelectedProjectId(p.id)}
                  >
                    <div className="new-chat-project-name">{p.name}</div>
                    <div className="new-chat-project-path">{p.path}</div>
                  </div>
                ))}
              </div>
            )}

            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setUseCustomPath(!useCustomPath)}
              style={{ marginTop: 8 }}
            >
              {useCustomPath ? '从列表选择' : '输入新路径'}
            </button>

            {useCustomPath && (
              <input
                className="form-input"
                value={customPath}
                onChange={(e) => setCustomPath(e.target.value)}
                placeholder="例如：D:\my-project"
                autoFocus
                style={{ marginTop: 8 }}
              />
            )}
          </div>

          <div className="modal-actions">
            <button className="btn btn-secondary" onClick={onClose}>取消</button>
            <button
              className="btn btn-primary"
              onClick={handleCreate}
              disabled={loading || (!selectedProjectId && !useCustomPath)}
            >
              {loading ? '创建中...' : '创建会话'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
