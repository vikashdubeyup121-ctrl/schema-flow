import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProjectCard } from '@/features/project/components/ProjectCard/ProjectCard';
import { FeaturesModal } from '@/features/onboarding/FeaturesModal';
import { ManageMembersModal } from '@/features/project/components/ManageMembersModal/ManageMembersModal';
import { ProfilePage } from '@/pages/profile/ProfilePage';
import { EditorPanel } from '@/features/editor/components/EditorPanel/EditorPanel';
import { parseApiError } from '@/shared/api/errorHandler';
import { apiClient } from '@/shared/api/apiClient';
import { AuthProvider } from '@/app/providers/AuthProvider';

vi.mock('@/features/project/hooks/useProjectMembers', () => ({
  useProjectMembers: () => ({
    members: [
      { id: 'm1', userId: 'u1', role: 'OWNER', user: { id: 'u1', name: 'Vinay', email: 'vinay@acme.com', pictureUrl: null } },
    ],
    invites: [
      { id: 'inv-1', projectId: 'p1', email: 'pending@acme.com', role: 'EDITOR', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
    ],
    domains: [
      { id: 'dom-1', projectId: 'p1', domain: 'acme.com', role: 'VIEWER', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
    ],
    isLoading: false,
    isInvitesLoading: false,
    isDomainsLoading: false,
    add: { isPending: false, mutateAsync: vi.fn() },
    updateRole: { isPending: false, mutate: vi.fn() },
    remove: { isPending: false, mutate: vi.fn() },
    updateInvite: { isPending: false, mutate: vi.fn() },
    deleteInvite: { isPending: false, mutate: vi.fn() },
    addDomain: { isPending: false, mutateAsync: vi.fn() },
    updateDomainRole: { isPending: false, mutate: vi.fn() },
    deleteDomain: { isPending: false, mutate: vi.fn() },
  }),
}));

describe('Sharing, Features Modal, Profile Navigation & Error Handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('ProjectCard displays Shared chip only when !isOwner', () => {
    const project = {
      id: 'p1',
      name: 'Shared DB',
      ownerId: 'other-user',
      diagramCount: 2,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };

    const { rerender } = render(
      <ProjectCard
        project={project}
        diagramCount={2}
        isSelected={false}
        isOwner={false}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onShare={vi.fn()}
      />,
    );
    expect(screen.getByText('Shared')).toBeInTheDocument();

    rerender(
      <ProjectCard
        project={project}
        diagramCount={2}
        isSelected={false}
        isOwner={true}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onShare={vi.fn()}
      />,
    );
    expect(screen.queryByText('Shared')).not.toBeInTheDocument();
  });

  it('FeaturesModal mentions green diff highlights and triggers Take Interactive Tour', () => {
    const onStartTour = vi.fn();
    const onClose = vi.fn();
    render(<FeaturesModal open={true} onClose={onClose} onStartTour={onStartTour} />);

    expect(screen.getByText(/green outline\/bar/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Take Interactive Tour'));
    expect(onClose).toHaveBeenCalled();
    expect(onStartTour).toHaveBeenCalled();
  });

  it('ManageMembersModal displays pending invites and blocks public domains like gmail.com', () => {
    const qc = new QueryClient();
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: null } as any);

    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <ManageMembersModal
            isOpen={true}
            onClose={vi.fn()}
            projectId="p1"
            projectName="Zomato"
            isOwner={true}
          />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText('pending@acme.com')).toBeInTheDocument();
    expect(screen.getByText('Waiting for first sign-in')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/By Company Domain/i));
    expect(screen.getByText('@acme.com')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('acme.com'), { target: { value: 'gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Allow/i }));
    expect(screen.getByText(/Public email providers/i)).toBeInTheDocument();
  });

  it('ProfilePage returns to editor when opened from workspace', () => {
    const qc = new QueryClient();
    localStorage.removeItem('schemaflow:token');

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[{ pathname: '/profile', state: { from: '/workspace/diag-99' } }]}>
          <AuthProvider>
            <Routes>
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/workspace/:diagramId" element={<div data-testid="editor-route">Editor</div>} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const backBtn = screen.getByRole('button', { name: /Back to Editor/i });
    fireEvent.click(backBtn);
    expect(screen.getByTestId('editor-route')).toBeInTheDocument();
  });

  it('ProjectCard disables Rename for VIEWERs and enables it for EDITORs', () => {
    const baseProject = {
      id: 'p1',
      name: 'Shared DB',
      ownerId: 'other-user',
      diagramCount: 2,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };

    const { rerender } = render(
      <ProjectCard
        project={{ ...baseProject, myRole: 'VIEWER' }}
        diagramCount={2}
        isSelected={false}
        isOwner={false}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onShare={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByLabelText('Project options'));
    expect(screen.getByRole('button', { name: /Rename/i })).toBeDisabled();

    rerender(
      <ProjectCard
        project={{ ...baseProject, myRole: 'EDITOR' }}
        diagramCount={2}
        isSelected={false}
        isOwner={false}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onShare={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /Rename/i })).not.toBeDisabled();
  });

  it('EditorPanel safely handles regex special characters in scroll-to-note events', () => {
    render(
      <EditorPanel
        value={'Note "Q4 [Draft] (v1)" {\n  \'hello\'\n}'}
        onChange={vi.fn()}
        width={320}
        onWidthChange={vi.fn()}
      />,
    );

    expect(() => {
      window.dispatchEvent(new CustomEvent('editor:scroll-to-note', { detail: 'Q4 [Draft] (v1)' }));
    }).not.toThrow();
  });

  it('parseApiError unwraps nested Fastify { error: { code, message } } responses', () => {
    const parsed = parseApiError({
      message: 'Request failed with status code 400',
      response: {
        status: 400,
        data: {
          success: false,
          error: { code: 'PUBLIC_DOMAIN_NOT_ALLOWED', message: 'Public email domains cannot be used.' },
        },
      },
    } as any);

    expect(parsed.code).toBe('PUBLIC_DOMAIN_NOT_ALLOWED');
    expect(parsed.message).toBe('Public email domains cannot be used.');
  });
});
