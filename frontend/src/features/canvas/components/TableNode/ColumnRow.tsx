import { memo, type ReactNode } from 'react';
import { Handle, Position } from '@/lib/reactflow';
import type { ColumnRowProps } from './TableNode.types';
import { REVIEW_STATE_COLORS } from '../../constants/canvas.constants';
import { PopoverTooltip } from '@/shared/components/Tooltip/PopoverTooltip';
import { FileText } from 'lucide-react';

function KeyBadge({ isPrimary, isForeign }: { isPrimary: boolean; isForeign: boolean }): ReactNode {
  if (isPrimary) {
    return (
      <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase leading-none" title="Primary Key">
        PK
      </span>
    );
  }
  if (isForeign) {
    return (
      <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase leading-none" title="Foreign Key">
        FK
      </span>
    );
  }
  return null;
}

export const ColumnRow = memo(function ColumnRow({ column, tableId, isHovered: _isHovered }: ColumnRowProps): ReactNode {
  const isDeleted = column.reviewState === 'deleted';
  const reviewColor = REVIEW_STATE_COLORS[column.reviewState];
  const showReviewBar = column.reviewState !== 'published';
  const hasEnum = (column.enumValues?.length ?? 0) > 0;

  const enumTooltipContent = hasEnum ? (
    <div className="space-y-1 min-w-[140px]">
      {column.enumValues?.map((v) => (
        <div key={v.name} className="flex items-center justify-between gap-3 font-mono text-[11px]">
          <span className="text-foreground">{v.name}</span>
          {v.note && <span className="text-muted-foreground font-sans">{v.note}</span>}
        </div>
      ))}
    </div>
  ) : null;

  return (
    <div
      className={`relative flex items-center gap-2 px-3 group/col border-b border-border/40 last:border-b-0 ${
        isDeleted ? 'opacity-50' : ''
      }`}
      style={{ height: 32, backgroundColor: showReviewBar ? `${reviewColor}12` : undefined }}
    >
      {/* Review state left bar */}
      {showReviewBar && (
        <div
          className="absolute left-0 top-0 bottom-0 w-0.5"
          style={{ backgroundColor: reviewColor }}
        />
      )}

      {/* Connection handle — target (left) */}
      <Handle
        type="target"
        position={Position.Left}
        id={`col-${column.id}-target`}
        className="!w-2 !h-2 !bg-muted-foreground !border-border opacity-0 group-hover/col:opacity-100 !left-[-5px] transition-opacity"
        style={{ top: '50%', transform: 'translateY(-50%)' }}
      />

      {/* Key badge */}
      <div className="w-6 shrink-0 flex items-center justify-center">
        <KeyBadge isPrimary={column.primaryKey} isForeign={column.foreignKey} />
      </div>

      {/* Column name + optional note icon */}
      <div className="flex-1 min-w-0 flex items-center gap-1.5">
        <span
          className={`text-xs text-foreground truncate ${isDeleted ? 'line-through' : ''}`}
          title={column.name}
        >
          {column.name}
        </span>
        {column.note && (
          <PopoverTooltip title="Column Note" content={column.note} className="inline-flex shrink-0">
            <FileText size={11} className="text-muted-foreground hover:text-foreground transition-colors" />
          </PopoverTooltip>
        )}
      </div>

      {/* Data type (with Enum hover preview if matched) */}
      {hasEnum ? (
        <PopoverTooltip
          title={`Enum: ${column.enumName ?? column.dataType.toLowerCase()}`}
          content={enumTooltipContent}
          className="inline-flex shrink-0 ml-2"
        >
          <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-violet-500/12 text-violet-700 dark:text-violet-300 border border-violet-500/25 cursor-help">
            {column.dataType}
            {column.nullable ? '' : '!'}
          </span>
        </PopoverTooltip>
      ) : (
        <span className="text-[11px] text-muted-foreground shrink-0 ml-2">
          {column.dataType}
          {column.nullable ? '' : '!'}
        </span>
      )}

      {/* Connection handle — source (right) */}
      <Handle
        type="source"
        position={Position.Right}
        id={`col-${column.id}-source`}
        className="!w-2 !h-2 !bg-muted-foreground !border-border opacity-0 group-hover/col:opacity-100 !right-[-5px] transition-opacity"
        style={{ top: '50%', transform: 'translateY(-50%)' }}
        data-tableid={tableId}
      />
    </div>
  );
});
