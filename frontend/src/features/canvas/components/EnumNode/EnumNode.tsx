import { memo, useCallback, type ReactNode } from 'react';
import type { Node, NodeProps } from '@/lib/reactflow';
import type { EnumNodeData } from '../../types/CanvasNode';

type EnumNodeType = Node<EnumNodeData, 'enum'>;
type EnumNodeProps = NodeProps<EnumNodeType>;

export const EnumNode = memo(function EnumNode({ data, selected }: EnumNodeProps): ReactNode {
  const handleDoubleClick = useCallback(() => {
    window.dispatchEvent(new CustomEvent('editor:scroll-to-enum', { detail: data.name }));
  }, [data.name]);

  return (
    <div
      className="rounded-lg overflow-hidden bg-card text-foreground select-none"
      style={{
        minWidth: 200,
        border: selected ? '2px solid hsl(var(--selected))' : '1px solid hsl(var(--border))',
        boxShadow: selected
          ? '0 0 0 2px hsl(var(--selected) / 0.25), 0 8px 20px -6px rgba(0, 0, 0, 0.18)'
          : '0 2px 8px -2px rgba(15, 23, 42, 0.12)',
      }}
    >
      <div
        onDoubleClick={handleDoubleClick}
        className="flex items-center justify-between gap-2 px-3 h-9 bg-[#6d28d9] text-white select-none cursor-pointer"
      >
        <span className="text-xs font-semibold truncate" title={data.name}>
          {data.name}
        </span>
        <span className="px-1.5 py-0.5 rounded bg-white/15 text-[10px] font-bold uppercase tracking-wider shrink-0">
          Enum
        </span>
      </div>

      <div className="divide-y divide-border/50">
        {data.values.length === 0 ? (
          <div className="px-3 py-2 text-xs text-muted-foreground italic">No values</div>
        ) : (
          data.values.map((val) => (
            <div
              key={val.name}
              className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
              title={val.note ?? undefined}
            >
              <span className="font-mono text-foreground truncate">{val.name}</span>
              {val.note && (
                <span className="text-[10px] text-muted-foreground truncate max-w-[110px]">
                  {val.note}
                </span>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
});
