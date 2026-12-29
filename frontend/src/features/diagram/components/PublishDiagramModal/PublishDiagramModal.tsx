import { useState, useCallback, type ReactNode } from 'react';
import { Modal } from '@/shared/components/Modal';
import { Button } from '@/shared/components/Button';

export interface PublishSummary {
  tablesAdded: number;
  tablesModified: number;
  tablesDeleted: number;
  columnsAdded: number;
  columnsModified: number;
  columnsDeleted: number;
}

interface PublishDiagramModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (versionNote?: string) => Promise<void> | void;
  isLoading: boolean;
  nextVersionNumber: number;
  isFirstPublish: boolean;
  hasChanges: boolean;
  summary: PublishSummary;
}

/**
 * Confirmation prompt shown before publishing a new schema snapshot,
 * displaying change summary messages and an optional version note input.
 */
export function PublishDiagramModal({
  open,
  onClose,
  onConfirm,
  isLoading,
  nextVersionNumber,
  isFirstPublish,
  hasChanges,
  summary,
}: PublishDiagramModalProps): ReactNode {
  const [versionNote, setVersionNote] = useState('');

  const handleClose = useCallback(() => {
    if (isLoading) return;
    setVersionNote('');
    onClose();
  }, [isLoading, onClose]);

  const handleSubmit = useCallback(async () => {
    if (!hasChanges || isLoading) return;
    const trimmed = versionNote.trim();
    await onConfirm(trimmed || undefined);
    setVersionNote('');
  }, [hasChanges, isLoading, versionNote, onConfirm]);

  const summaryBadges = [
    summary.tablesAdded > 0 && { label: `+${summary.tablesAdded} table${summary.tablesAdded === 1 ? '' : 's'}`, tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25' },
    summary.tablesModified > 0 && { label: `~${summary.tablesModified} table${summary.tablesModified === 1 ? '' : 's'} modified`, tone: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25' },
    summary.tablesDeleted > 0 && { label: `-${summary.tablesDeleted} table${summary.tablesDeleted === 1 ? '' : 's'} deleted`, tone: 'text-red-600 dark:text-red-400 bg-red-500/10 border-red-500/25' },
    summary.columnsAdded > 0 && { label: `+${summary.columnsAdded} col${summary.columnsAdded === 1 ? '' : 's'}`, tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25' },
    summary.columnsModified > 0 && { label: `~${summary.columnsModified} col${summary.columnsModified === 1 ? '' : 's'} changed`, tone: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25' },
    summary.columnsDeleted > 0 && { label: `-${summary.columnsDeleted} col${summary.columnsDeleted === 1 ? '' : 's'} deleted`, tone: 'text-red-600 dark:text-red-400 bg-red-500/10 border-red-500/25' },
  ].filter(Boolean) as Array<{ label: string; tone: string }>;

  return (
    <Modal
      open={open}
      title={`Publish Version v${nextVersionNumber}.0`}
      onClose={handleClose}
      size="md"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={handleClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleSubmit}
            isLoading={isLoading}
            disabled={!hasChanges || isLoading}
          >
            {`Publish v${nextVersionNumber}.0`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!hasChanges ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
            No unpublished changes detected since the last published version. Edit your schema before publishing a new version.
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-surface px-3.5 py-3 space-y-2">
            <p className="text-xs text-foreground leading-relaxed">
              {isFirstPublish
                ? `You are about to publish your first schema snapshot (v${nextVersionNumber}.0). Once published, this version will appear in History and future edits will be tracked against it.`
                : `Publishing creates an immutable snapshot (v${nextVersionNumber}.0) in your version history and updates the baseline for future diff highlights.`}
            </p>
            {summaryBadges.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {summaryBadges.map((b) => (
                  <span
                    key={b.label}
                    className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium ${b.tone}`}
                  >
                    {b.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="publish-version-note" className="text-xs font-medium text-foreground">
              Version note <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <span className="text-[11px] text-muted-foreground">{versionNote.length}/500</span>
          </div>
          <textarea
            id="publish-version-note"
            rows={3}
            maxLength={500}
            value={versionNote}
            onChange={(e) => setVersionNote(e.target.value)}
            placeholder="Describe what changed in this version (e.g. Added user roles and updated email constraints)..."
            disabled={isLoading || !hasChanges}
            autoFocus
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none disabled:opacity-50"
          />
          <p className="text-[11px] text-muted-foreground">
            This note will be visible to your team in the History tab for v{nextVersionNumber}.0.
          </p>
        </div>
      </div>
    </Modal>
  );
}
