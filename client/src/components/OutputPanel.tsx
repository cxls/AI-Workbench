import type { SendMessageResponse } from '@shared';

interface Props {
  result: SendMessageResponse | null;
}

export function OutputPanel({ result }: Props) {
  if (!result) return null;

  return (
    <div className="output-panel">
      <div className="output-header">
        <span>执行结果</span>
        <span>Exit code: {result.exitCode}</span>
      </div>

      <div className="output-command">$ {result.command}</div>

      <div className="output-body">{result.output || '(无输出)'}</div>

      <div
        className={`output-exit-code ${result.exitCode === 0 ? 'success' : 'error'}`}
      >
        {result.exitCode === 0 ? '执行成功' : `执行失败 (exit code: ${result.exitCode})`}
      </div>
    </div>
  );
}
