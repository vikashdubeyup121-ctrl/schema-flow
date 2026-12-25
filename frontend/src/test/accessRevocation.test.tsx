import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { apiClient } from '@/shared/api/apiClient';
import { AuthProvider } from '@/app/providers/AuthProvider';
import { WorkspaceCanvas } from '@/widgets/workspaceCanvas/WorkspaceCanvas';
import * as diagramMutations from '@/features/diagram/api/mutations';
import { useEditorStore } from '@/features/editor/stores/editor.store';

vi.mock('driver.js', () => ({
  driver: vi.fn(() => ({
    drive: vi.fn(),
    destroy: vi.fn(),
  })),
}));

vi.mock('@/features/canvas', () => ({
  CanvasCore: () => <div data-testid="mock-canvas" />,
  CanvasToolbar: () => <div data-testid="mock-toolbar" />,
  CanvasContextMenu: () => null,
  CanvasStatusBar: () => <div data-testid="status-bar" />,
  useCanvasAutosave: ({ onSave }: { onSave: () => Promise<void> }) => ({
    status: 'idle',
    lastSavedAt: null,
    flush: async () => {
      try {
        await onSave();
      } catch {
        // autosave catches internally
      }
    },
  }),
}));

describe('WorkspaceCanvas Access Revocation Handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('schemaflow:token', 'test-token');
    localStorage.setItem('schemaflow:tourCompleted', 'true');
    useEditorStore.setState({ dslText: '', isOpen: true, width: 320 });
  });

  it('navigates to /dashboard when initial diagram load returns 403 Forbidden (e.g. after refresh)', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/auth/me') {
        return { data: { user: { id: 'u1', email: 'u1@acme.com', name: 'User 1' } } } as any;
      }
      if (url === '/diagrams/diag-revoked') {
        return Promise.reject({ status: 403, code: 'FORBIDDEN', message: 'FORBIDDEN' });
      }
      return { data: [] } as any;
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/workspace/diag-revoked']}>
          <AuthProvider>
            <Routes>
              <Route path="/workspace/:diagramId" element={<WorkspaceCanvas diagramId="diag-revoked" />} />
              <Route path="/dashboard" element={<div data-testid="dashboard-page">Dashboard</div>} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-page')).toBeInTheDocument();
    });
  });

  it('navigates to /dashboard when saving changes returns 403 and access check confirms removal', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let accessRevoked = false;

    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/auth/me') {
        return { data: { user: { id: 'u1', email: 'u1@acme.com', name: 'User 1' } } } as any;
      }
      if (url === '/diagrams/diag-1') {
        if (accessRevoked) {
          return Promise.reject({ status: 403, code: 'FORBIDDEN', message: 'FORBIDDEN' });
        }
        return {
          data: {
            id: 'diag-1',
            projectId: 'proj-1',
            name: 'Shared Schema',
            dslText: 'Table users { id int [pk] }',
            publishedDslText: null,
            versionTag: 'Draft',
            viewport: { x: 0, y: 0, zoom: 1 },
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
            updatedBy: 'u1',
            versions: [],
          },
        } as any;
      }
      if (url === '/projects/proj-1') {
        return {
          data: {
            id: 'proj-1',
            name: 'Shared Project',
            ownerId: 'owner-99',
            myRole: 'EDITOR',
            diagramCount: 1,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        } as any;
      }
      if (url === '/projects/proj-1/members') {
        return {
          data: [{ id: 'm1', userId: 'u1', role: 'EDITOR', user: { id: 'u1', name: 'User 1', email: 'u1@acme.com' } }],
        } as any;
      }
      return { data: [] } as any;
    });

    vi.spyOn(diagramMutations, 'updateDiagram').mockImplementation(async () => {
      accessRevoked = true;
      return Promise.reject({ status: 403, code: 'FORBIDDEN', message: 'FORBIDDEN' });
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/workspace/diag-1']}>
          <AuthProvider>
            <Routes>
              <Route path="/workspace/:diagramId" element={<WorkspaceCanvas diagramId="diag-1" />} />
              <Route path="/dashboard" element={<div data-testid="dashboard-page">Dashboard</div>} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('mock-canvas')).toBeInTheDocument();
    });

    // Trigger manual save (Menu -> Save Changes) after access is revoked
    fireEvent.click(screen.getByText('Menu'));
    fireEvent.click(screen.getByText('Save Changes'));

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-page')).toBeInTheDocument();
    });
  });
});
