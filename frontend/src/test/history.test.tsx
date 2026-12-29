import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { EditorPanel } from '@/features/editor/components/EditorPanel/EditorPanel';
import { PublishDiagramModal } from '@/features/diagram/components/PublishDiagramModal/PublishDiagramModal';
import { parseDsl } from '@/features/editor/services/dslParser.service';
import { dslAstToCanvasNodes } from '@/features/editor/services/dslToCanvas.service';
import { serializeToDsl } from '@/features/editor/services/dslSerializer.service';
import { mapDiagramResponseToDiagram } from '@/features/diagram/api/mapper';
import { fetchVersionById, versionQueryOptions } from '@/features/diagram/api/queries';
import { apiClient } from '@/shared/api/apiClient';
import { useEditorStore } from '@/features/editor/stores/editor.store';

vi.mock('driver.js', () => ({
  driver: vi.fn(() => ({
    drive: vi.fn(),
    destroy: vi.fn(),
  })),
}));

vi.mock('@/features/diagram/api/mutations', () => ({
  updateDiagram: vi.fn().mockResolvedValue({ id: 'diag-1', name: 'Orders', projectId: 'proj-1' }),
  publishDiagram: vi.fn().mockResolvedValue({ id: 'diag-1', name: 'Orders', projectId: 'proj-1' }),
}));

vi.mock('@/features/canvas', () => ({
  CanvasCore: ({ nodes }: { nodes: any[] }) => (
    <div data-testid="mock-canvas" data-node-count={nodes.length}>
      {nodes.filter((n) => !n.hidden).map((n) => (
        <div
          key={n.id}
          data-testid={`canvas-node-${n.data?.name || n.id}`}
          data-review-state={n.data?.reviewState}
        >
          {n.data?.name}
        </div>
      ))}
    </div>
  ),
  CanvasToolbar: ({ onToggleShowChanges, showOnlyChanges, onPublish }: any) => (
    <div>
      <button onClick={onToggleShowChanges} data-testid="toggle-diff-btn">
        {showOnlyChanges ? 'Show all' : 'Show only changes'}
      </button>
      {onPublish && (
        <button onClick={onPublish} data-testid="toolbar-publish-btn">
          Publish
        </button>
      )}
    </div>
  ),
  CanvasContextMenu: () => null,
  CanvasStatusBar: () => <div data-testid="status-bar" />,
  useCanvasAutosave: () => ({ status: 'idle', lastSavedAt: null, flush: vi.fn() }),
}));

describe('History Feature — Extensive Unit & Component Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useEditorStore.setState({ dslText: '', isOpen: true, width: 320 });
  });

  describe('EditorPanel History Tab', () => {
    it('shows empty state when there are no published versions (even if drafts exist)', () => {
      render(
        <EditorPanel
          value="Table users { id int [pk] }"
          onChange={vi.fn()}
          width={320}
          onWidthChange={vi.fn()}
          versions={[
            { id: 'draft-1', versionNumber: 1, status: 'DRAFT' },
          ]}
        />,
      );

      fireEvent.click(screen.getByText('History'));
      expect(screen.getByText('No published versions yet.')).toBeInTheDocument();
    });

    it('sorts PUBLISHED versions descending and renders publisher name, email, and fallback', () => {
      const onPreviewVersion = vi.fn();
      render(
        <EditorPanel
          value="Table users { id int [pk] }"
          onChange={vi.fn()}
          width={320}
          onWidthChange={vi.fn()}
          onPreviewVersion={onPreviewVersion}
          versions={[
            {
              id: 'v1',
              versionNumber: 1,
              status: 'PUBLISHED',
              versionNote: 'Added initial users table',
              publishedAt: '2026-01-10T10:00:00Z',
              publishedBy: 'user-11111',
              publishedByUser: { name: 'Alice' },
            },
            {
              id: 'v3',
              versionNumber: 3,
              status: 'PUBLISHED',
              publishedAt: '2026-01-12T10:00:00Z',
              publishedBy: 'user-33333',
              publishedByUser: { email: 'charlie@acme.com' },
            },
            {
              id: 'v2',
              versionNumber: 2,
              status: 'PUBLISHED',
              publishedAt: '2026-01-11T10:00:00Z',
              publishedBy: 'user-22222',
              publishedByUser: null,
            },
            {
              id: 'v4-draft',
              versionNumber: 4,
              status: 'DRAFT',
            },
          ]}
        />,
      );

      fireEvent.click(screen.getByText('History'));

      const headings = screen.getAllByText(/^v\d+\.0$/).map((el) => el.textContent);
      expect(headings).toEqual(['v3.0', 'v2.0', 'v1.0']);
      expect(screen.queryByText('v4.0')).not.toBeInTheDocument();

      expect(screen.getByText('by Alice')).toBeInTheDocument();
      expect(screen.getByText('Added initial users table')).toBeInTheDocument();
      expect(screen.getByText('by charlie@acme.com')).toBeInTheDocument();
      expect(screen.getByText('by User user-')).toBeInTheDocument();

      fireEvent.click(screen.getByText('v2.0'));
      expect(onPreviewVersion).toHaveBeenCalledWith(expect.objectContaining({ id: 'v2', versionNumber: 2 }));
    });

    it('switches back cleanly from History tab to DBML Code tab', () => {
      const { container } = render(
        <EditorPanel
          value="Table users { id int [pk] }"
          onChange={vi.fn()}
          width={320}
          onWidthChange={vi.fn()}
          versions={[]}
        />,
      );

      fireEvent.click(screen.getByText('History'));
      expect(screen.getByText('No published versions yet.')).toBeVisible();

      fireEvent.click(screen.getByText('DBML Code'));
      expect(screen.queryByText('No published versions yet.')).not.toBeInTheDocument();
      expect(container.querySelector('.cm-editor')).toBeInTheDocument();
    });
  });

  describe('Diagram Mapper & Version Queries', () => {
    it('maps DiagramResponse including versions and versionTag', () => {
      const mapped = mapDiagramResponseToDiagram({
        id: 'd1',
        name: 'Orders',
        projectId: 'p1',
        latestPublishedVersionId: 'v2',
        activeDraftVersionId: 'v3',
        dslText: 'Table a { id int }',
        publishedDslText: 'Table a { id int }',
        versionTag: 'v2.0',
        viewport: { x: 0, y: 0, zoom: 1 },
        createdAt: '2026-01-01',
        updatedAt: '2026-01-02',
        updatedBy: 'u1',
        versions: [{ id: 'v2', versionNumber: 2, status: 'PUBLISHED' }],
      });

      expect(mapped.versionTag).toBe('v2.0');
      expect(mapped.versions).toHaveLength(1);
    });

    it('fetches immutable version details via fetchVersionById & versionQueryOptions', async () => {
      const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
        data: { id: 'v2', versionNumber: 2, dslText: 'Table old_users { id int [pk] }' },
      } as any);

      const opts = versionQueryOptions('diag-1', 'v2');
      expect(opts.staleTime).toBe(Infinity);
      expect(opts.enabled).toBe(true);

      const data = await fetchVersionById('diag-1', 'v2');
      expect(getSpy).toHaveBeenCalledWith('/diagrams/diag-1/versions/v2');
      expect(data.dslText).toContain('old_users');
    });
  });

  describe('WorkspaceCanvas History Preview, Restore & Diff Filter', () => {
    it('previews a historical version, filters diff changes, exits preview, and restores a version', async () => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const { WorkspaceCanvas } = await import('@/widgets/workspaceCanvas/WorkspaceCanvas');
      const { AuthProvider } = await import('@/app/providers/AuthProvider');
      const { updateDiagram } = await import('@/features/diagram/api/mutations');

      const draftDsl = `Table users {
  id uuid [pk]
}
Table new_draft_table {
  id uuid [pk]
}`;
      const publishedDsl = `Table users {
  id uuid [pk]
}`;
      const v1Dsl = `Table legacy_orders {
  id int [pk]
}`;

      vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
        if (url === '/auth/me') {
          return { data: { user: { id: 'u1', email: 'vinay@acme.com', name: 'Vinay' } } } as any;
        }
        if (url === '/diagrams/diag-1') {
          return {
            data: {
              id: 'diag-1',
              projectId: 'proj-1',
              name: 'Food Schema',
              dslText: draftDsl,
              publishedDslText: publishedDsl,
              versionTag: 'v2.0 (Draft)',
              viewport: { x: 0, y: 0, zoom: 1 },
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-02T00:00:00Z',
              updatedBy: 'u1',
              versions: [
                { id: 'v2', versionNumber: 2, status: 'PUBLISHED', publishedAt: '2026-01-02T00:00:00Z' },
                { id: 'v1', versionNumber: 1, status: 'PUBLISHED', publishedAt: '2026-01-01T00:00:00Z' },
              ],
            },
          } as any;
        }
        if (url === '/projects/proj-1') {
          return {
            data: {
              id: 'proj-1',
              name: 'Zomato',
              ownerId: 'u1',
              diagramCount: 1,
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-01T00:00:00Z',
            },
          } as any;
        }
        if (url === '/projects/proj-1/members') {
          return { data: [{ id: 'm1', userId: 'u1', role: 'OWNER', user: { id: 'u1', name: 'Vinay', email: 'vinay@acme.com' } }] } as any;
        }
        if (url === '/diagrams/diag-1/versions/v1') {
          return { data: { id: 'v1', versionNumber: 1, dslText: v1Dsl } } as any;
        }
        return { data: [] } as any;
      });

      localStorage.setItem('schemaflow:token', 'test-token');
      localStorage.setItem('schemaflow:tourCompleted', 'true');

      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <AuthProvider>
              <WorkspaceCanvas diagramId="diag-1" />
            </AuthProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('canvas-node-users')).toBeInTheDocument();
        expect(screen.getByTestId('canvas-node-new_draft_table')).toBeInTheDocument();
      });

      // Toggle diff view: only newly added table should remain visible
      fireEvent.click(screen.getByTestId('toggle-diff-btn'));
      expect(screen.queryByTestId('canvas-node-users')).not.toBeInTheDocument();
      expect(screen.getByTestId('canvas-node-new_draft_table')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('toggle-diff-btn'));

      // Open History tab and preview v1.0
      fireEvent.click(screen.getByText('History'));
      fireEvent.click(screen.getByText('v1.0'));

      await waitFor(() => {
        expect(screen.getByText(/Previewing v1\.0/)).toBeInTheDocument();
      });

      await waitFor(() => {
        expect(screen.getByTestId('canvas-node-legacy_orders')).toBeInTheDocument();
      }, { timeout: 2000 });

      // Exit preview should restore draftBackup
      fireEvent.click(screen.getByText('Exit Preview'));
      await waitFor(() => {
        expect(screen.queryByText(/Previewing v1\.0/)).not.toBeInTheDocument();
        expect(screen.getByTestId('canvas-node-new_draft_table')).toBeInTheDocument();
      }, { timeout: 2000 });

      // Preview v1.0 again and restore
      fireEvent.click(screen.getByText('v1.0'));
      await waitFor(() => {
        expect(screen.getByText('Restore Version')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Restore Version'));

      await waitFor(() => {
        expect(updateDiagram).toHaveBeenCalledWith('diag-1', undefined, 'proj-1', v1Dsl);
      });
    });

    it('renders v1.0 preview all green (created) and v2.0 preview diffed against v1.0, and publishes via modal with optional versionNote', async () => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const { WorkspaceCanvas } = await import('@/widgets/workspaceCanvas/WorkspaceCanvas');
      const { AuthProvider } = await import('@/app/providers/AuthProvider');
      const { publishDiagram } = await import('@/features/diagram/api/mutations');

      const v1Dsl = `Table users {
  id uuid [pk]
  name varchar
}`;
      const v2Dsl = `Table users {
  id uuid [pk]
  name text [not null]
  ios varchar
}`;
      const draftDsl = `Table users {
  id uuid [pk]
  name text [not null]
  ios varchar
  android varchar
}`;

      vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
        if (url === '/auth/me') {
          return { data: { user: { id: 'u1', email: 'vinay@acme.com', name: 'Vinay' } } } as any;
        }
        if (url === '/diagrams/diag-2') {
          return {
            data: {
              id: 'diag-2',
              projectId: 'proj-1',
              name: 'Mobile Schema',
              dslText: draftDsl,
              publishedDslText: v2Dsl,
              versionTag: 'v2.0 (Draft)',
              viewport: { x: 0, y: 0, zoom: 1 },
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-02T00:00:00Z',
              updatedBy: 'u1',
              versions: [
                { id: 'v2', versionNumber: 2, status: 'PUBLISHED', versionNote: 'Added ios', publishedAt: '2026-01-02T00:00:00Z' },
                { id: 'v1', versionNumber: 1, status: 'PUBLISHED', versionNote: 'Initial', publishedAt: '2026-01-01T00:00:00Z' },
              ],
            },
          } as any;
        }
        if (url === '/projects/proj-1') {
          return {
            data: { id: 'proj-1', name: 'Zomato', ownerId: 'u1', diagramCount: 1, createdAt: '2026-01-01', updatedAt: '2026-01-01' },
          } as any;
        }
        if (url === '/projects/proj-1/members') {
          return { data: [{ id: 'm1', userId: 'u1', role: 'OWNER', user: { id: 'u1', name: 'Vinay', email: 'vinay@acme.com' } }] } as any;
        }
        if (url === '/diagrams/diag-2/versions/v1') {
          return { data: { id: 'v1', versionNumber: 1, dslText: v1Dsl } } as any;
        }
        if (url === '/diagrams/diag-2/versions/v2') {
          return { data: { id: 'v2', versionNumber: 2, dslText: v2Dsl } } as any;
        }
        return { data: [] } as any;
      });

      localStorage.setItem('schemaflow:token', 'test-token');
      localStorage.setItem('schemaflow:tourCompleted', 'true');

      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <AuthProvider>
              <WorkspaceCanvas diagramId="diag-2" />
            </AuthProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('canvas-node-users')).toHaveAttribute('data-review-state', 'modified');
      });

      // Preview v1.0: should compare against empty baseline -> all tables created (green)
      fireEvent.click(screen.getByText('History'));
      expect(screen.getByText('Added ios')).toBeInTheDocument();
      fireEvent.click(screen.getByText('v1.0'));
      await waitFor(() => {
        expect(screen.getByText(/Previewing v1\.0/)).toBeInTheDocument();
        expect(screen.getByTestId('canvas-node-users')).toHaveAttribute('data-review-state', 'created');
      }, { timeout: 2000 });

      // Preview v2.0: should compare v2.0 against v1.0 -> modified!
      fireEvent.click(screen.getByText('v2.0'));
      await waitFor(() => {
        expect(screen.getByText(/Previewing v2\.0/)).toBeInTheDocument();
        expect(screen.getByTestId('canvas-node-users')).toHaveAttribute('data-review-state', 'modified');
      }, { timeout: 2000 });

      // Exit preview and test Publish modal with optional version note
      fireEvent.click(screen.getByText('Exit Preview'));
      await waitFor(() => {
        expect(screen.queryByText(/Previewing v2\.0/)).not.toBeInTheDocument();
      }, { timeout: 2000 });

      fireEvent.click(screen.getByTestId('toolbar-publish-btn'));
      expect(screen.getByText('Publish Version v3.0')).toBeInTheDocument();

      const noteInput = screen.getByLabelText(/Version note/i);
      fireEvent.change(noteInput, { target: { value: 'Added android column' } });
      fireEvent.click(screen.getByRole('button', { name: 'Publish v3.0' }));

      await waitFor(() => {
        expect(publishDiagram).toHaveBeenCalledWith('diag-2', 'proj-1', 'Added android column');
      });
    });
  });

  describe('Schema Diffing & PublishDiagramModal', () => {
    it('detects created, modified, and deleted columns and tables, and excludes deleted items on serialize', () => {
      const publishedAst = parseDsl(`
Table users {
  id uuid [pk]
  email varchar
  legacy_col text
}
Table temp_logs {
  id int [pk]
}
`);
      const draftAst = parseDsl(`
Table users {
  id uuid [pk]
  email text [not null, unique]
  ios varchar
}
`);

      // Before first publish (no publishedAst): all tables and columns are green ('created')
      const initialNodes = dslAstToCanvasNodes(publishedAst, [], []).nodes;
      const initialUsers = initialNodes.find((n) => (n.data as any).name === 'users')!;
      expect((initialUsers.data as any).reviewState).toBe('created');
      expect((initialUsers.data as any).columns.every((c: any) => c.reviewState === 'created')).toBe(true);

      // Diff against publishedAst
      const { nodes, edges } = dslAstToCanvasNodes(draftAst, [], [], publishedAst);
      const usersNode = nodes.find((n) => (n.data as any).name === 'users')!;
      expect((usersNode.data as any).reviewState).toBe('modified');

      const cols = (usersNode.data as any).columns;
      expect(cols.find((c: any) => c.name === 'id').reviewState).toBe('unchanged');
      expect(cols.find((c: any) => c.name === 'email').reviewState).toBe('modified');
      expect(cols.find((c: any) => c.name === 'ios').reviewState).toBe('created');
      expect(cols.find((c: any) => c.name === 'legacy_col').reviewState).toBe('deleted');

      const deletedTable = nodes.find((n) => (n.data as any).name === 'temp_logs')!;
      expect((deletedTable.data as any).reviewState).toBe('deleted');
      expect((deletedTable.data as any).columns[0].reviewState).toBe('deleted');

      // Serializing back to DBML must omit deleted tables & deleted columns
      const serialized = serializeToDsl(nodes, edges);
      expect(serialized).not.toContain('legacy_col');
      expect(serialized).not.toContain('temp_logs');
      expect(serialized).toContain('ios varchar');
    });

    it('PublishDiagramModal shows summary, disables submit when unchanged, and passes optional versionNote', async () => {
      const onConfirm = vi.fn().mockResolvedValue(undefined);
      const { rerender } = render(
        <PublishDiagramModal
          open={true}
          onClose={vi.fn()}
          onConfirm={onConfirm}
          isLoading={false}
          nextVersionNumber={1}
          isFirstPublish={true}
          hasChanges={false}
          summary={{ tablesAdded: 0, tablesModified: 0, tablesDeleted: 0, columnsAdded: 0, columnsModified: 0, columnsDeleted: 0 }}
        />,
      );

      expect(screen.getByText(/No unpublished changes detected/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Publish v1.0' })).toBeDisabled();

      rerender(
        <PublishDiagramModal
          open={true}
          onClose={vi.fn()}
          onConfirm={onConfirm}
          isLoading={false}
          nextVersionNumber={1}
          isFirstPublish={true}
          hasChanges={true}
          summary={{ tablesAdded: 2, tablesModified: 0, tablesDeleted: 0, columnsAdded: 6, columnsModified: 0, columnsDeleted: 0 }}
        />,
      );

      expect(screen.getByText('+2 tables')).toBeInTheDocument();
      expect(screen.getByText('+6 cols')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/Version note/i), { target: { value: '  First release  ' } });
      fireEvent.click(screen.getByRole('button', { name: 'Publish v1.0' }));
      await waitFor(() => {
        expect(onConfirm).toHaveBeenCalledWith('First release');
      });
    });
  });
});
