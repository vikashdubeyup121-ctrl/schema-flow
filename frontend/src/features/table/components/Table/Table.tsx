import {
  memo,
  useCallback,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { ChevronDownIcon, ChevronRightIcon, SettingsIcon } from '@/shared/icons';
import { Table2, FileText } from 'lucide-react';
import { PopoverTooltip } from '@/shared/components/Tooltip/PopoverTooltip';
import { useTableStore } from '../../stores/table.store';
import { useCanvasSelectionStore } from '@/features/canvas/stores/canvasSelection.store';
import { useCanvasHoverStore } from '@/features/canvas/stores/canvasHover.store';
import { REVIEW_STATE_COLORS, TABLE_COLORS } from '@/features/canvas/constants/canvas.constants';
import { ReviewIndicator } from '@/features/review';
import { ColumnList } from '@/features/column/components/ColumnList';
import { useClickOutside } from '@/shared/hooks';
import { TABLE } from './Table.constants';
import type { TableProps } from './Table.types';

export const Table = memo(function Table({ tableId }: TableProps): ReactNode {
  const table = useTableStore((s) => s.tables[tableId]);
  const updateTable = useTableStore((s) => s.updateTable);
  const isSelected = useCanvasSelectionStore((s) => s.selectedTableIds.has(tableId));

  // Hover: track whether any table is hovered, and whether this table is the hovered one or connected
  const hoveredId = useCanvasHoverStore((s) => s.hoveredId);
  const isHovered = hoveredId === tableId;
  const isHoverActive = hoveredId !== null;
  const isConnected = useCanvasHoverStore((s) => s.highlightedTableIds.has(tableId));

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isRecordsExpanded, setIsRecordsExpanded] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);
  useClickOutside(settingsRef, () => setIsSettingsOpen(false));

  const handleToggleSettings = useCallback((e: MouseEvent) => {
    e.stopPropagation();
    setIsSettingsOpen((prev) => !prev);
  }, []);

  const handleChangeColor = useCallback((color: string) => {
    updateTable(tableId, { color });
    window.dispatchEvent(new CustomEvent('canvas:change-table-color', {
      detail: { tableId, color }
    }));
    setIsSettingsOpen(false);
  }, [updateTable, tableId]);

  const handleDoubleClick = useCallback(() => {
    if (!table) return;
    window.dispatchEvent(new CustomEvent('editor:scroll-to-table', { detail: table.name }));
  }, [table]);

  const handleToggleCollapse = useCallback(
    (e: MouseEvent) => {
      if (!table) return;
      e.stopPropagation();
      updateTable(tableId, { collapsed: !table.collapsed });
    },
    [tableId, table, updateTable],
  );

  if (!table) return null;

  // Dim this table when hover is active and it's neither the hovered table nor a connected table
  const shouldDim = isHoverActive && !isHovered && !isConnected;
  const isDeleted = table.reviewState === 'deleted';

  const reviewBorderColor = REVIEW_STATE_COLORS[table.reviewState];
  const borderStyle =
    table.reviewState !== 'published' && table.reviewState !== 'unchanged'
      ? `2px solid ${reviewBorderColor}`
      : isSelected || isHovered
        ? '2px solid hsl(var(--selected))'
        : '1px solid hsl(var(--border))';

  const estimatedHeight =
    TABLE.HEADER_HEIGHT + (table.collapsed ? 0 : table.columnIds.length) * TABLE.ROW_HEIGHT;

  const totalRecordRows = (table.records ?? []).reduce((acc, r) => acc + r.rows.length, 0);

  const recordsTooltipContent = totalRecordRows > 0 ? (
    <div className="space-y-2 max-w-[320px] overflow-x-auto">
      {(table.records ?? []).map((block, idx) => (
        <table key={idx} className="w-full text-[11px] border-collapse">
          {block.columns.length > 0 && (
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                {block.columns.map((col) => (
                  <th key={col} className="pr-2.5 pb-1 font-medium font-mono">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {block.rows.slice(0, 6).map((row, rIdx) => (
              <tr key={rIdx} className="border-b border-border/40 last:border-b-0">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="pr-2.5 py-0.5 text-foreground font-mono truncate max-w-[110px]">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  ) : null;

  return (
    <div
      className="rounded-lg overflow-hidden select-none"
      style={{
        backgroundColor: table.color ? `color-mix(in srgb, ${table.color} 6%, hsl(var(--card)))` : 'hsl(var(--card))',
        border: borderStyle,
        minWidth: TABLE.MIN_WIDTH,
        minHeight: estimatedHeight,
        opacity: isDeleted ? 0.6 : shouldDim ? 0.35 : 1,
        transition: 'opacity 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease',
        boxShadow: isSelected
          ? '0 0 0 2px hsl(var(--selected)), 0 10px 24px -6px rgba(0, 0, 0, 0.22)'
          : '0 2px 8px -2px rgba(15, 23, 42, 0.12)',
      }}
    >
      {/* Table Header */}
      <div
        className={`flex items-center gap-2 px-3 select-none ${isSelected ? 'ring-2 ring-inset ring-selected' : ''}`}
        style={{ height: TABLE.HEADER_HEIGHT, backgroundColor: table.color, borderBottom: '1px solid hsl(var(--border))' }}
      >
        {/* Table name */}
        <span
          className="flex-1 text-sm font-semibold text-white truncate cursor-pointer"
          onDoubleClick={handleDoubleClick}
          title={table.name}
        >
          {table.name}
        </span>

        {table.note && (
          <PopoverTooltip title="Table Note" content={table.note} className="inline-flex shrink-0 nodrag">
            <FileText size={13} className="text-white/80 hover:text-white transition-colors" />
          </PopoverTooltip>
        )}

        {/* Review badge */}
        <ReviewIndicator reviewState={table.reviewState} className="shrink-0 text-white" />

        {/* Settings / Color Picker */}
        <div ref={settingsRef} className="relative">
          <button
            onClick={handleToggleSettings}
            aria-label="Table settings"
            className="text-white/80 hover:text-white transition-colors shrink-0 p-0.5 rounded nodrag"
          >
            <SettingsIcon size={14} />
          </button>
          
          {isSettingsOpen && (
            <div className="absolute right-0 top-full mt-1 bg-card border border-border rounded-lg shadow-xl p-2 z-50 flex flex-col gap-2 nodrag">
              <div className="flex gap-1">
                {TABLE_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleChangeColor(c);
                    }}
                    className={`w-5 h-5 rounded-full border border-white/20 hover:scale-110 transition-transform ${table.color === c ? 'ring-2 ring-white ring-offset-1 ring-offset-card' : ''}`}
                    style={{ backgroundColor: c }}
                    aria-label={`Select color ${c}`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2 px-1">
                <span className="text-xs text-muted-foreground font-medium">Hex</span>
                <input
                  type="text"
                  value={table.color}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateTable(tableId, { color: val });
                  }}
                  onBlur={(e) => {
                    window.dispatchEvent(new CustomEvent('canvas:change-table-color', {
                      detail: { tableId, color: e.target.value }
                    }));
                  }}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      window.dispatchEvent(new CustomEvent('canvas:change-table-color', {
                        detail: { tableId, color: (e.target as HTMLInputElement).value }
                      }));
                      setIsSettingsOpen(false);
                    }
                  }}
                  className="w-full bg-background border border-border rounded px-2 py-0.5 text-xs text-foreground outline-none focus:border-primary"
                  placeholder="#000000"
                />
              </div>
            </div>
          )}
        </div>

        {/* Collapse toggle */}
        <button
          onClick={handleToggleCollapse}
          aria-label={table.collapsed ? 'Expand table' : 'Collapse table'}
          className="text-white/80 hover:text-white transition-colors shrink-0 p-0.5 rounded nodrag"
        >
          {table.collapsed ? <ChevronRightIcon size={14} /> : <ChevronDownIcon size={14} />}
        </button>
      </div>

      {/* Column list */}
      {!table.collapsed && (
        <div className="flex flex-col">
          {table.columnIds.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted-foreground italic">
              No columns yet
            </div>
          ) : (
            <ColumnList tableId={tableId} />
          )}
        </div>
      )}

      {/* Sample Records Footer (Hover preview + Click to expand) */}
      {!table.collapsed && totalRecordRows > 0 && (
        <div className="border-t border-border/70 bg-surface/80">
          <PopoverTooltip
            title={`Sample Records (${totalRecordRows})`}
            content={recordsTooltipContent}
            className="w-full block"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsRecordsExpanded((prev) => !prev);
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors nodrag"
            >
              <span className="flex items-center gap-1.5">
                <Table2 size={12} className="text-selected" />
                Records ({totalRecordRows})
              </span>
              <span>{isRecordsExpanded ? 'Hide' : 'View'}</span>
            </button>
          </PopoverTooltip>

          {isRecordsExpanded && (
            <div className="px-2.5 pb-2 pt-1 overflow-x-auto border-t border-border/50 bg-card/90 nodrag">
              {(table.records ?? []).map((block, idx) => (
                <table key={idx} className="w-full text-[10px] border-collapse">
                  {block.columns.length > 0 && (
                    <thead>
                      <tr className="border-b border-border text-left text-muted-foreground">
                        {block.columns.map((col) => (
                          <th key={col} className="pr-2 pb-1 font-medium font-mono">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="border-b border-border/40 last:border-b-0">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="pr-2 py-0.5 text-foreground font-mono whitespace-nowrap">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
