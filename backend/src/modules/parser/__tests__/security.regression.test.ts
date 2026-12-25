import { describe, it, expect, vi } from 'vitest';
import { ImportParserService } from '../service/import-parser.service';
import { SchemaService } from '../../schema/service/schema.service';
import { ProjectService } from '../../project/service/project.service';
import { GoogleService } from '../../auth/service/google.service';
import { normalizeDomain } from '../../project/constants/blocked-domains';

describe('Security & QA Regression Suite', () => {
  it('blocks unauthorized users and VIEWERs from ImportParserService.parseAndImport (IDOR protection)', async () => {
    const mockDiagramService: any = {
      get: vi.fn().mockRejectedValue(new Error('FORBIDDEN')),
    };
    const importService = new ImportParserService(mockDiagramService);

    await expect(
      importService.parseAndImport('attacker-id', 'victim-diag', 'postgres', 'CREATE TABLE x (id int);', 'replace'),
    ).rejects.toThrow('FORBIDDEN');

    expect(mockDiagramService.get).toHaveBeenCalledWith('attacker-id', 'victim-diag', 'EDITOR');
  });

  it('allows shared VIEWER to read SchemaService.getSchema but blocks applyPatch', async () => {
    const schemaRepo: any = {
      getVersion: vi.fn().mockResolvedValue({ id: 'v1', diagramId: 'd1', status: 'DRAFT' }),
      loadSchema: vi.fn().mockResolvedValue({ tables: [], relationships: [], notes: [] }),
    };
    const prisma: any = {
      diagram: {
        findUnique: vi.fn().mockResolvedValue({ id: 'd1', projectId: 'p1', project: { ownerId: 'owner-1' } }),
      },
    };
    const projectService: any = {
      findById: vi.fn(async (_uid: string, _pid: string, role: string) => {
        if (role === 'EDITOR') throw new Error('FORBIDDEN');
        return { id: 'p1', myRole: 'VIEWER' };
      }),
    };

    const service = new SchemaService(schemaRepo, prisma, projectService);
    await expect(service.getSchema('viewer-1', 'v1')).resolves.toEqual({ tables: [], relationships: [], notes: [] });
    await expect(service.applyPatch('viewer-1', 'v1', [])).rejects.toThrow('FORBIDDEN');
  });

  it('prevents removing or modifying the project owner and strips ports in normalizeDomain', async () => {
    const repo: any = {
      findById: vi.fn().mockResolvedValue({
        id: 'p1',
        ownerId: 'owner-1',
        members: [{ userId: 'owner-1', role: 'OWNER' }],
        domainAccess: [],
      }),
      removeMember: vi.fn(),
      updateMemberRole: vi.fn(),
    };
    const service = new ProjectService(repo, { sendProjectInvite: vi.fn() } as any);

    await expect(service.removeMember('owner-1', 'p1', 'owner-1')).rejects.toThrow('CANNOT_MODIFY_OWNER');
    await expect(service.updateMemberRole('owner-1', 'p1', 'owner-1', 'VIEWER')).rejects.toThrow(
      'CANNOT_MODIFY_OWNER',
    );
    expect(repo.removeMember).not.toHaveBeenCalled();
    expect(normalizeDomain('https://@Acme.COM:8443/team')).toBe('acme.com');
  });

  it('enriches myRole on ProjectService.list for shared projects', async () => {
    const repo: any = {
      findUserById: vi.fn().mockResolvedValue({ id: 'u2', email: 'u2@acme.com' }),
      findByOwner: vi.fn().mockResolvedValue([
        { id: 'p-owned', ownerId: 'u2', members: [], domainAccess: [] },
        { id: 'p-viewer', ownerId: 'u1', members: [{ role: 'VIEWER' }], domainAccess: [] },
        { id: 'p-domain', ownerId: 'u1', members: [], domainAccess: [{ role: 'EDITOR' }] },
      ]),
      countByOwner: vi.fn().mockResolvedValue(3),
    };
    const service = new ProjectService(repo, { sendProjectInvite: vi.fn() } as any);
    const res = await service.list('u2', 1, 20);

    expect(res.projects.map((p: any) => p.myRole)).toEqual(['OWNER', 'VIEWER', 'EDITOR']);
  });

  it('rejects unverified Google OAuth emails', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ email: 'spoof@acme.com', name: 'Spoof', verified_email: false }),
    }) as any;

    try {
      const google = new GoogleService();
      await expect(google.getProfile('fake-token')).rejects.toThrow('EMAIL_NOT_VERIFIED');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
