import { useState, useCallback } from 'react';
import type { CliConfig, CliTestResult } from '@shared';
import { testCli, updateCli, deleteCli } from '../api';

interface Props {
  clis: CliConfig[];
  onChanged: () => void;
  onAddClick: () => void;
}

export function CliManager({ clis, onChanged, onAddClick }: Props) {
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<Record<string, CliTestResult>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<CliConfig>>({});
  const [error, setError] = useState<string | null>(null);

  const handleToggle = useCallback(
    async (cli: CliConfig) => {
      try {
        await updateCli(cli.id, { enabled: !cli.enabled });
        onChanged();
      } catch (e: any) {
        setError(e.message);
      }
    },
    [onChanged],
  );

  const handleTest = useCallback(async (cliId: string) => {
    setTesting(cliId);
    try {
      const result = await testCli(cliId);
      setTestResult((prev) => ({ ...prev, [cliId]: result }));
    } finally {
      setTesting(null);
    }
  }, []);

  const handleStartEdit = useCallback((cli: CliConfig) => {
    setEditingId(cli.id);
    setEditForm({
      name: cli.name,
      command: cli.command,
      imageRefPrefix: cli.imageRefPrefix,
    });
    setError(null);
  }, []);

  const handleSaveEdit = useCallback(async () => {
    if (!editingId) return;
    try {
      await updateCli(editingId, editForm);
      setEditingId(null);
      onChanged();
    } catch (e: any) {
      setError(e.message);
    }
  }, [editingId, editForm, onChanged]);

  const handleCancelEdit = useCallback(() => {
    setEditingId(null);
    setError(null);
  }, []);

  const handleDelete = useCallback(
    async (id: string) => {
      if (!confirm(`确定删除 CLI: ${id}?`)) return;
      try {
        await deleteCli(id);
        onChanged();
      } catch (e: any) {
        setError(e.message);
      }
    },
    [onChanged],
  );

  return (
    <div className="cli-manager">
      <div className="cli-manager-header">
        <h2 className="cli-manager-title">CLI 管理</h2>
        <button className="btn btn-primary btn-sm mt-10" onClick={onAddClick}>
          + 添加 CLI
        </button>
      </div>

      {error && <div className="app-error">{error}</div>}

      <div className="cli-list">
        {clis.map((cli) => {
          const isEditing = editingId === cli.id;
          const test = testResult[cli.id];

          return (
            <div key={cli.id} className="cli-card">
              <div className="cli-card-header">
                <div className="cli-card-info">
                  {isEditing ? (
                    <input
                      className="cli-edit-input"
                      value={editForm.name || ''}
                      onChange={(e) =>
                        setEditForm((f) => ({ ...f, name: e.target.value }))
                      }
                      placeholder="名称"
                    />
                  ) : (
                    <span className="cli-card-name">{cli.name}</span>
                  )}
                  {cli.builtin && <span className="cli-badge">内置</span>}
                </div>
                <label className="cli-toggle">
                  <input
                    type="checkbox"
                    checked={cli.enabled}
                    onChange={() => handleToggle(cli)}
                  />
                  <span className="cli-toggle-slider" />
                </label>
              </div>

              <div className="cli-card-body">
                <div className="cli-field">
                  <label>命令</label>
                  {isEditing ? (
                    <input
                      className="cli-edit-input mono"
                      value={editForm.command || ''}
                      onChange={(e) =>
                        setEditForm((f) => ({ ...f, command: e.target.value }))
                      }
                      placeholder="命令路径"
                    />
                  ) : (
                    <code className="cli-field-value">{cli.command}</code>
                  )}
                </div>
                <div className="cli-field">
                  <label>图片引用格式</label>
                  {isEditing ? (
                    <input
                      className="cli-edit-input mono"
                      value={editForm.imageRefPrefix || ''}
                      onChange={(e) =>
                        setEditForm((f) => ({
                          ...f,
                          imageRefPrefix: e.target.value,
                        }))
                      }
                      placeholder="@ 或 --image "
                    />
                  ) : (
                    <code className="cli-field-value">
                      {cli.imageRefPrefix}path/to/image.png
                    </code>
                  )}
                </div>
              </div>

              <div className="cli-card-actions">
                {isEditing ? (
                  <>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={handleSaveEdit}
                    >
                      保存
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={handleCancelEdit}
                    >
                      取消
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleTest(cli.id)}
                      disabled={testing === cli.id}
                    >
                      {testing === cli.id ? '检测中...' : '测试'}
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleStartEdit(cli)}
                    >
                      编辑
                    </button>
                    {!cli.builtin && (
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDelete(cli.id)}
                      >
                        删除
                      </button>
                    )}
                  </>
                )}
              </div>

              {test && (
                <div
                  className={`cli-test-result ${test.available ? 'success' : 'error'}`}
                >
                  {test.available ? (
                    <>
                      <span className="cli-test-icon">✓</span>
                      <span>可用 — {test.version || 'OK'}</span>
                    </>
                  ) : (
                    <>
                      <span className="cli-test-icon">✗</span>
                      <span>不可用 — {test.error || '未知错误'}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
