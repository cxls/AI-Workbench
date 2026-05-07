import type { CliConfig } from '@shared';

interface Props {
  clis: CliConfig[];
  selected: string;
  onChange: (id: string) => void;
}

export function CliSelector({ clis, selected, onChange }: Props) {
  return (
    <div className="cli-selector">
      {clis.map((cli) => (
        <button
          key={cli.id}
          className={`cli-option ${selected === cli.id ? 'active' : ''} ${!cli.enabled ? 'disabled' : ''}`}
          onClick={() => cli.enabled && onChange(cli.id)}
          disabled={!cli.enabled}
        >
          {cli.name}
        </button>
      ))}
    </div>
  );
}
