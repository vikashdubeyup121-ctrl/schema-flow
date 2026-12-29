import { memo, useEffect, useRef, useCallback, useState, type ReactNode, type MouseEvent as ReactMouseEvent } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, Compartment } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { linter, type Diagnostic } from '@codemirror/lint';
import { StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { parseDsl } from '../../services/dslParser.service';
import { useThemeStore } from '@/shared/stores/theme.store';

// ─── Forgiving DBML Linter ─────────────────────────────────────────────────────

const dslLinter = linter((view) => {
  const diagnostics: Diagnostic[] = [];
  const doc = view.state.doc;
  const ast = parseDsl(doc.toString());

  for (const d of ast.diagnostics ?? []) {
    const safeLine = Math.min(Math.max(1, d.line), doc.lines);
    const lineInfo = doc.line(safeLine);
    diagnostics.push({
      from: lineInfo.from,
      to: lineInfo.to,
      severity: d.severity,
      message: d.message,
    });
  }

  return diagnostics;
});

// ─── Expanded DBML Syntax Highlighter ──────────────────────────────────────────

const dslLanguage = StreamLanguage.define<{ inBlockComment?: boolean }>({
  startState() {
    return { inBlockComment: false };
  },
  token(stream, state) {
    if (state.inBlockComment) {
      if (stream.match(/.*?\*\//)) {
        state.inBlockComment = false;
      } else {
        stream.skipToEnd();
      }
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match(/^\/\*/)) {
      state.inBlockComment = true;
      return 'comment';
    }
    if (stream.match(/^\/\/.*/)) return 'comment';
    if (stream.match(/^(?:TableGroup|TablePartial|Table|Enum|Project|Records|Note|Ref|indexes|checks|as)\b/i)) return 'keyword';
    if (stream.match(/^(?:varchar|nvarchar|uuid|integer|int|bigint|smallint|decimal|numeric|float|real|double|text|char|boolean|bool|date|datetime|timestamp|timestamptz|json|jsonb|bytea|serial|bigserial)\b/i)) return 'typeName';
    if (stream.match(/^(?:primary key|not null|pk|null|unique|increment|default|note|ref|headercolor|color|delete|update|optional|example|database_type|name|type)\b/i)) return 'modifier';
    if (stream.match(/^'''[\s\S]*?'''/)) return 'string';
    if (stream.match(/^'(?:[^'\\]|\\.)*'/)) return 'string';
    if (stream.match(/^"(?:[^"\\]|\\.)*"/)) return 'string';
    if (stream.match(/^`[^`]*`/)) return 'string';
    if (stream.match(/^#[0-9a-fA-F]{3,8}\b/)) return 'number';
    if (stream.match(/^\??(?:<>|[><-])\??/)) return 'operator';
    if (stream.match(/^[{}[\]().,:~]/)) return 'punctuation';
    if (stream.match(/^[a-zA-Z_][a-zA-Z0-9_-]*/)) return 'variableName';
    if (stream.match(/^[0-9]+(?:\.[0-9]+)?/)) return 'number';
    stream.next();
    return null;
  },
  languageData: {
    commentTokens: { line: '// ' },
  },
});

const lightHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: '#6d28d9', fontWeight: '600' },
  { tag: tags.typeName, color: '#0369a1' },
  { tag: tags.modifier, color: '#b45309' },
  { tag: tags.string, color: '#047857' },
  { tag: tags.number, color: '#c2410c' },
  { tag: tags.comment, color: '#6b7280', fontStyle: 'italic' },
  { tag: tags.operator, color: '#2563eb', fontWeight: '600' },
  { tag: tags.variableName, color: '#111827' },
  { tag: tags.punctuation, color: '#64748b' },
]);

const lightCodeMirrorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'hsl(var(--card))',
    color: 'hsl(var(--foreground))',
  },
  '.cm-activeLine': {
    backgroundColor: 'rgba(15, 23, 42, 0.04)',
  },
  '&:has(.cm-selectionBackground) .cm-activeLine': {
    backgroundColor: 'transparent',
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'rgba(37, 99, 235, 0.22) !important',
  },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
    backgroundColor: 'rgba(37, 99, 235, 0.24) !important',
  },
  '.cm-cursor': {
    borderLeftColor: 'hsl(var(--selected))',
  },
}, { dark: false });

const darkCodeMirrorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'hsl(var(--card))',
    color: 'hsl(var(--foreground))',
  },
  '.cm-activeLine': {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  '&:has(.cm-selectionBackground) .cm-activeLine': {
    backgroundColor: 'transparent',
  },
  '.cm-selectionBackground': {
    backgroundColor: 'rgba(59, 130, 246, 0.35) !important',
  },
  '.cm-cursor': {
    borderLeftColor: '#60a5fa',
  },
}, { dark: true });

const SIDEBAR_MIN_WIDTH = 240;
const SIDEBAR_MAX_WIDTH = 640;

const baseAppTheme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: '13px',
    fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Code", ui-monospace, SFMono-Regular, monospace',
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'inherit',
  },
  '.cm-content': {
    padding: '12px 0',
    caretColor: 'hsl(var(--selected))',
  },
  '.cm-focused': {
    outline: 'none !important',
  },
  '&.cm-focused': {
    outline: 'none !important',
  },
  '.cm-editor.cm-focused': {
    outline: 'none !important',
  },
  '.cm-gutters': {
    borderRight: '1px solid hsl(var(--border))',
    backgroundColor: 'hsl(var(--surface))',
    color: 'hsl(var(--muted-foreground))',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'hsl(var(--surface-hover))',
    color: 'hsl(var(--foreground))',
  },
});

interface EditorVersion {
  id: string;
  versionNumber: number;
  status: string;
  versionNote?: string | null;
  publishedAt?: string | null;
  publishedBy?: string | null;
  publishedByUser?: { name?: string | null; email?: string | null } | null;
}

interface EditorPanelProps {
  value: string;
  onChange: (value: string) => void;
  width: number;
  onWidthChange: (width: number) => void;
  onSave?: () => void;
  isReadOnly?: boolean;
  versions?: EditorVersion[];
  onPreviewVersion?: (version: EditorVersion) => void;
}

export const EditorPanel = memo(function EditorPanel({
  value,
  onChange,
  width,
  onWidthChange,
  onSave,
  isReadOnly = false,
  versions = [],
  onPreviewVersion,
}: EditorPanelProps): ReactNode {
  const [activeTab, setActiveTab] = useState<'code' | 'history'>('code');
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const themeCompartmentRef = useRef(new Compartment());
  const isExternalUpdateRef = useRef(false);

  const getThemeExtension = useCallback(
    (theme: 'light' | 'dark') =>
      theme === 'dark'
        ? [oneDark, darkCodeMirrorTheme]
        : [lightCodeMirrorTheme, syntaxHighlighting(lightHighlightStyle)],
    [],
  );

  // Initialize CodeMirror
  useEffect(() => {
    if (!containerRef.current) return;

    const state = EditorState.create({
      doc: value,
      extensions: [
        basicSetup,
        baseAppTheme,
        themeCompartmentRef.current.of(getThemeExtension(resolvedTheme)),
        dslLinter,
        dslLanguage,
        EditorState.readOnly.of(isReadOnly),
        keymap.of([
          indentWithTab,
          {
            key: 'Mod-s',
            run: () => {
              if (onSave) onSave();
              return true;
            },
          },
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isExternalUpdateRef.current) {
            onChange(update.state.doc.toString());
          }
        }),
        EditorView.domEventHandlers({
          dblclick(e, view) {
            const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
            if (pos !== null) {
              const line = view.state.doc.lineAt(pos);
              const match = /^\s*[Tt]able\s+("[^"]+"|[a-zA-Z0-9_.-]+)/.exec(line.text);
              if (match?.[1]) {
                const name = match[1].replace(/"/g, '').split('.').pop();
                if (name) window.dispatchEvent(new CustomEvent('canvas:scroll-to-table', { detail: name }));
              }
              const noteMatch = /^\s*[Nn]ote\s+(?:"([^"]+)"|'([^']+)'|(\w+))\s*\{/.exec(line.text);
              if (noteMatch) {
                const title = noteMatch[1] || noteMatch[2] || noteMatch[3];
                if (title) {
                  window.dispatchEvent(new CustomEvent('canvas:scroll-to-note', { detail: title }));
                }
              }
            }
            return false;
          },
        }),
        EditorView.lineWrapping,
      ],
    });

    const view = new EditorView({ state, parent: containerRef.current });
    viewRef.current = view;

    const escapeRegExp = (val: string) => val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const handleScrollToTable = (e: CustomEvent<string>) => {
      if (!viewRef.current) return;
      const v = viewRef.current;
      const doc = v.state.doc.toString();
      const escaped = escapeRegExp(e.detail);
      const regex = new RegExp(`^\\s*[Tt]able\\s+(?:[a-zA-Z0-9_]+\\.)?"?${escaped}"?\\b`, 'm');
      const match = regex.exec(doc);
      if (match) {
        v.dispatch({
          selection: { anchor: match.index },
          effects: EditorView.scrollIntoView(match.index, { y: 'center' }),
        });
      }
    };
    const handleScrollToNote = (e: CustomEvent<string>) => {
      if (!viewRef.current) return;
      const v = viewRef.current;
      const doc = v.state.doc.toString();
      const escaped = escapeRegExp(e.detail);
      const regex = new RegExp(`^\\s*[Nn]ote\\s+(?:"${escaped}"|'${escaped}'|${escaped})\\s*\\{`, 'm');
      const match = regex.exec(doc);
      if (match) {
        v.dispatch({
          selection: { anchor: match.index },
          effects: EditorView.scrollIntoView(match.index, { y: 'center' }),
        });
      }
    };
    const handleScrollToEnum = (e: CustomEvent<string>) => {
      if (!viewRef.current) return;
      const v = viewRef.current;
      const doc = v.state.doc.toString();
      const escaped = escapeRegExp(e.detail);
      const regex = new RegExp(`^\\s*[Ee]num\\s+(?:[a-zA-Z0-9_]+\\.)?"?${escaped}"?\\b`, 'm');
      const match = regex.exec(doc);
      if (match) {
        v.dispatch({
          selection: { anchor: match.index },
          effects: EditorView.scrollIntoView(match.index, { y: 'center' }),
        });
      }
    };
    window.addEventListener('editor:scroll-to-table', handleScrollToTable as EventListener);
    window.addEventListener('editor:scroll-to-note', handleScrollToNote as EventListener);
    window.addEventListener('editor:scroll-to-enum', handleScrollToEnum as EventListener);

    return () => {
      window.removeEventListener('editor:scroll-to-table', handleScrollToTable as EventListener);
      window.removeEventListener('editor:scroll-to-note', handleScrollToNote as EventListener);
      window.removeEventListener('editor:scroll-to-enum', handleScrollToEnum as EventListener);
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReadOnly]);

  // Dynamically update CodeMirror theme when light/dark toggles
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompartmentRef.current.reconfigure(getThemeExtension(resolvedTheme)),
    });
  }, [resolvedTheme, getThemeExtension]);

  // Sync external value changes into the editor
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;

    isExternalUpdateRef.current = true;
    const selection = view.state.selection;
    const mainAnchor = selection.main.anchor;

    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
      selection: { anchor: Math.min(mainAnchor, value.length) },
    });
    isExternalUpdateRef.current = false;
  }, [value]);

  const handleResizeMouseDown = useCallback(
    (e: ReactMouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = width;

      const onMouseMove = (ev: globalThis.MouseEvent): void => {
        const delta = ev.clientX - startX;
        const next = Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, startWidth + delta));
        onWidthChange(next);
      };

      const onMouseUp = (): void => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [width, onWidthChange],
  );

  return (
    <div
      data-tour="editor-panel"
      className="relative flex flex-col h-full border-r border-border bg-card shrink-0"
      style={{ width }}
    >
      {/* Header Tabs */}
      <div className="flex items-center justify-between px-3 border-b border-border bg-surface h-10">
        <div className="flex items-center gap-4 h-full">
          <button
            onClick={() => setActiveTab('code')}
            className={`text-xs font-semibold uppercase tracking-wide h-full border-b-2 transition-colors ${
              activeTab === 'code'
                ? 'border-selected text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            DBML Code
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`text-xs font-semibold uppercase tracking-wide h-full border-b-2 transition-colors ${
              activeTab === 'history'
                ? 'border-selected text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            History
          </button>
        </div>
        <span className="text-[10px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-background border border-border">
          DBML
        </span>
      </div>

      {/* Editor */}
      <div
        ref={containerRef}
        className="flex-1 overflow-hidden"
        style={{ display: activeTab === 'code' ? 'block' : 'none' }}
        onKeyDown={(e) => {
          if (isReadOnly) {
            const navKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Tab', 'Escape'];
            if (!navKeys.includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
              import('@/shared/stores/toast.store').then((m) => m.Toast.warning('You only have view permissions for this diagram.'));
            }
          }
        }}
      />

      {/* History Timeline */}
      {activeTab === 'history' && (
        <div className="flex-1 overflow-y-auto p-4 bg-card text-foreground">
          {versions.filter((v) => v.status === 'PUBLISHED').length === 0 ? (
            <div className="text-sm text-muted-foreground text-center mt-10">No published versions yet.</div>
          ) : (
            <div className="space-y-3">
              {versions
                .filter((v) => v.status === 'PUBLISHED')
                .sort((a, b) => b.versionNumber - a.versionNumber)
                .map((v) => (
                  <div
                    key={v.id}
                    className="bg-surface border border-border rounded-lg p-3 hover:border-selected/50 cursor-pointer transition-colors"
                    onClick={() => onPreviewVersion?.(v)}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-foreground text-sm">v{v.versionNumber}.0</span>
                      <span className="text-[11px] font-medium text-muted-foreground bg-background border border-border px-2 py-0.5 rounded-full">
                        {v.status}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Published {v.publishedAt ? new Date(v.publishedAt).toLocaleDateString() : 'Unknown'}
                    </div>
                    {v.publishedBy && (
                      <div className="text-xs text-muted-foreground mt-1">
                        by {v.publishedByUser?.name || v.publishedByUser?.email || `User ${v.publishedBy.slice(0, 5)}`}
                      </div>
                    )}
                    {v.versionNote && (
                      <p className="mt-2 text-xs text-foreground/90 bg-background/70 border border-border/60 rounded-md px-2.5 py-1.5 whitespace-pre-wrap break-words">
                        {v.versionNote}
                      </p>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Resize handle */}
      <div
        onMouseDown={handleResizeMouseDown}
        className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-selected/50 transition-colors group"
        aria-label="Resize editor"
      >
        <div className="absolute inset-y-0 right-0 w-4 -translate-x-1.5" />
      </div>
    </div>
  );
});
