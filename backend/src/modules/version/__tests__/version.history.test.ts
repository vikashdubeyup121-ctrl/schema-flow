import { describe, it, expect, vi, beforeEach } from 'vitest';
import { VersionService } from '../service/version.service';
import { DraftService } from '../service/draft.service';
import { PublishService } from '../service/publish.service';
import { DiagramMapper } from '../../diagram/mapper/diagram.mapper';
import { DiagramRepository } from '../../diagram/repository/diagram.repository';

function createMockPrisma() {
  const tx: any = {
    diagramVersion: {
      update: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    schemaTable: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    schemaColumn: {
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    schemaRelationship: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    schemaNote: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    diagram: {
      create: vi.fn(),
      update: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
  };

  const prisma: any = {
    ...tx,
    diagram: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    diagramVersion: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    schemaTable: {
      ...tx.schemaTable,
      count: vi.fn().mockResolvedValue(0),
    },
    schemaColumn: {
      ...tx.schemaColumn,
      count: vi.fn().mockResolvedValue(0),
    },
    $transaction: vi.fn(async (fn: (client: any) => any) => fn(tx)),
    __tx: tx,
  };

  return prisma;
}

describe('History & Versioning Backend Suite', () => {
  let prisma: ReturnType<typeof createMockPrisma>;

  beforeEach(() => {
    prisma = createMockPrisma();
  });

  describe('VersionService', () => {
    it('throws DIAGRAM_NOT_FOUND when diagram does not exist', async () => {
      prisma.diagram.findUnique.mockResolvedValue(null);
      const versionRepo: any = { getVersionHistory: vi.fn() };
      const draftService: any = {};
      const publishService: any = {};
      const projectService: any = { findById: vi.fn() };

      const service = new VersionService(prisma, versionRepo, draftService, publishService, projectService);
      await expect(service.getVersionHistory('user-1', 'diag-missing')).rejects.toThrow('DIAGRAM_NOT_FOUND');
    });

    it('allows project owner to read version history', async () => {
      const history = [
        { id: 'v2', versionNumber: 2, status: 'PUBLISHED' },
        { id: 'v1', versionNumber: 1, status: 'PUBLISHED' },
      ];
      prisma.diagram.findUnique.mockResolvedValue({
        id: 'diag-1',
        projectId: 'proj-1',
        project: { ownerId: 'owner-1' },
      });
      const versionRepo: any = { getVersionHistory: vi.fn().mockResolvedValue(history) };
      const service = new VersionService(prisma, versionRepo, {} as any, {} as any, { findById: vi.fn() } as any);

      const result = await service.getVersionHistory('owner-1', 'diag-1');
      expect(result).toEqual(history);
      expect(versionRepo.getVersionHistory).toHaveBeenCalledWith('diag-1');
    });

    it('allows shared VIEWER to read history via ProjectService, but blocks draft creation', async () => {
      prisma.diagram.findUnique.mockResolvedValue({
        id: 'diag-1',
        projectId: 'proj-1',
        project: { ownerId: 'owner-1' },
      });
      const projectService: any = {
        findById: vi.fn(async (_uid: string, _pid: string, role: string) => {
          if (role === 'EDITOR') throw new Error('FORBIDDEN');
          return { id: 'proj-1' };
        }),
      };
      const versionRepo: any = { getVersionHistory: vi.fn().mockResolvedValue([{ id: 'v1', versionNumber: 1 }]) };
      const draftService: any = { createDraft: vi.fn() };
      const service = new VersionService(prisma, versionRepo, draftService, {} as any, projectService);

      await expect(service.getVersionHistory('viewer-1', 'diag-1')).resolves.toHaveLength(1);
      await expect(service.createDraft('viewer-1', 'diag-1')).rejects.toThrow('FORBIDDEN');
      expect(draftService.createDraft).not.toHaveBeenCalled();
    });

    it('allows shared EDITOR to create, discard, and publish drafts', async () => {
      prisma.diagram.findUnique.mockResolvedValue({
        id: 'diag-1',
        projectId: 'proj-1',
        project: { ownerId: 'owner-1' },
      });
      const projectService: any = { findById: vi.fn().mockResolvedValue({ id: 'proj-1' }) };
      const draftService: any = {
        createDraft: vi.fn().mockResolvedValue({ id: 'draft-2', versionNumber: 2 }),
        discardDraft: vi.fn().mockResolvedValue(undefined),
      };
      const publishService: any = {
        publishDraft: vi.fn().mockResolvedValue({ id: 'draft-2', status: 'PUBLISHED' }),
      };
      const service = new VersionService(prisma, {} as any, draftService, publishService, projectService);

      await expect(service.createDraft('editor-1', 'diag-1')).resolves.toMatchObject({ id: 'draft-2' });
      await expect(service.discardDraft('editor-1', 'diag-1')).resolves.toBeUndefined();
      await expect(service.publishDraft('editor-1', 'diag-1', 3)).resolves.toMatchObject({ status: 'PUBLISHED' });
      expect(publishService.publishDraft).toHaveBeenCalledWith('diag-1', 'editor-1', 3);
    });

    it('computes review summary counts for a version', async () => {
      prisma.diagramVersion.findUnique.mockResolvedValue({ id: 'v2', diagramId: 'diag-1' });
      prisma.diagram.findUnique.mockResolvedValue({
        id: 'diag-1',
        projectId: 'proj-1',
        project: { ownerId: 'owner-1' },
      });
      prisma.schemaTable.count
        .mockResolvedValueOnce(2) // CREATED
        .mockResolvedValueOnce(1) // MODIFIED
        .mockResolvedValueOnce(1); // DELETED
      prisma.schemaColumn.count.mockResolvedValueOnce(5);

      const service = new VersionService(prisma, {} as any, {} as any, {} as any, { findById: vi.fn() } as any);
      const summary = await service.getReviewSummary('owner-1', 'v2');

      expect(summary).toEqual({
        summary: {
          tablesCreated: 2,
          tablesModified: 1,
          tablesDeleted: 1,
          columnsCreated: 5,
        },
      });
    });

    it('throws VERSION_NOT_FOUND when getReviewSummary receives missing versionId', async () => {
      prisma.diagramVersion.findUnique.mockResolvedValue(null);
      const service = new VersionService(prisma, {} as any, {} as any, {} as any, { findById: vi.fn() } as any);
      await expect(service.getReviewSummary('owner-1', 'missing')).rejects.toThrow('VERSION_NOT_FOUND');
    });
  });

  describe('DraftService', () => {
    it('throws DRAFT_ALREADY_EXISTS when an active draft already exists', async () => {
      const repo: any = {
        findDraftByDiagramId: vi.fn().mockResolvedValue({ id: 'draft-1' }),
      };
      const service = new DraftService(prisma, repo);
      await expect(service.createDraft('diag-1', 'user-1')).rejects.toThrow('DRAFT_ALREADY_EXISTS');
    });

    it('throws PUBLISHED_VERSION_NOT_FOUND when no published baseline exists', async () => {
      const repo: any = {
        findDraftByDiagramId: vi.fn().mockResolvedValue(null),
        findPublishedByDiagramId: vi.fn().mockResolvedValue(null),
      };
      const service = new DraftService(prisma, repo);
      await expect(service.createDraft('diag-1', 'user-1')).rejects.toThrow('PUBLISHED_VERSION_NOT_FOUND');
    });

    it('clones tables, columns, relationships, and notes from latest published version into new draft', async () => {
      const repo: any = {
        findDraftByDiagramId: vi.fn().mockResolvedValue(null),
        findPublishedByDiagramId: vi.fn().mockResolvedValue({ id: 'pub-1', versionNumber: 1 }),
        createDraft: vi.fn().mockResolvedValue({ id: 'draft-2', versionNumber: 2, status: 'DRAFT' }),
      };

      prisma.__tx.schemaTable.findMany.mockResolvedValue([
        {
          id: 'old-tbl-1',
          lineageId: 'lin-t1',
          name: 'users',
          description: 'Users',
          color: '#2563eb',
          x: 10,
          y: 20,
          width: 240,
          collapsed: false,
          columns: [
            {
              id: 'old-col-1',
              lineageId: 'lin-c1',
              name: 'id',
              datatype: 'UUID',
              nullable: false,
              primaryKey: true,
              uniqueKey: true,
              defaultValue: null,
              note: 'PK',
              position: 0,
            },
          ],
        },
        {
          id: 'old-tbl-2',
          lineageId: 'lin-t2',
          name: 'orders',
          description: null,
          color: '#dc2626',
          x: 300,
          y: 20,
          width: 240,
          collapsed: false,
          columns: [
            {
              id: 'old-col-2',
              lineageId: 'lin-c2',
              name: 'user_id',
              datatype: 'UUID',
              nullable: false,
              primaryKey: false,
              uniqueKey: false,
              defaultValue: null,
              note: null,
              position: 0,
            },
          ],
        },
      ]);

      let tblCounter = 0;
      prisma.__tx.schemaTable.create.mockImplementation(async () => ({ id: `new-tbl-${++tblCounter}` }));
      let colCounter = 0;
      prisma.__tx.schemaColumn.create.mockImplementation(async () => ({ id: `new-col-${++colCounter}` }));

      prisma.__tx.schemaRelationship.findMany.mockResolvedValue([
        {
          lineageId: 'lin-r1',
          sourceTableId: 'old-tbl-2',
          sourceColumnId: 'old-col-2',
          targetTableId: 'old-tbl-1',
          targetColumnId: 'old-col-1',
          relationshipType: 'MANY_TO_ONE',
        },
      ]);
      prisma.__tx.schemaNote.findMany.mockResolvedValue([
        {
          lineageId: 'lin-n1',
          title: 'Architecture',
          markdown: 'Hello',
          color: '#d97706',
          x: 50,
          y: 60,
          width: 240,
          height: 160,
        },
      ]);

      const service = new DraftService(prisma, repo);
      const draft = await service.createDraft('diag-1', 'user-1');

      expect(draft.id).toBe('draft-2');
      expect(repo.createDraft).toHaveBeenCalledWith(prisma.__tx, 'diag-1', 'pub-1', 'user-1', 2);
      expect(prisma.__tx.schemaTable.create).toHaveBeenCalledTimes(2);
      expect(prisma.__tx.schemaColumn.create).toHaveBeenCalledTimes(2);
      expect(prisma.__tx.schemaRelationship.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          versionId: 'draft-2',
          sourceTableId: 'new-tbl-2',
          sourceColumnId: 'new-col-2',
          targetTableId: 'new-tbl-1',
          targetColumnId: 'new-col-1',
          reviewState: 'UNCHANGED',
        }),
      });
      expect(prisma.__tx.schemaNote.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          versionId: 'draft-2',
          title: 'Architecture',
          reviewState: 'UNCHANGED',
        }),
      });
      expect(prisma.__tx.diagram.update).toHaveBeenCalledWith({
        where: { id: 'diag-1' },
        data: { activeDraftVersionId: 'draft-2' },
      });
    });

    it('discards draft versions and clears activeDraftVersionId', async () => {
      const service = new DraftService(prisma, {} as any);
      await service.discardDraft('diag-1');

      expect(prisma.__tx.diagramVersion.deleteMany).toHaveBeenCalledWith({
        where: { diagramId: 'diag-1', status: 'DRAFT' },
      });
      expect(prisma.__tx.diagram.update).toHaveBeenCalledWith({
        where: { id: 'diag-1' },
        data: { activeDraftVersionId: null },
      });
    });
  });

  describe('PublishService', () => {
    it('throws DRAFT_NOT_FOUND if no active draft exists', async () => {
      const repo: any = { findDraftByDiagramId: vi.fn().mockResolvedValue(null) };
      const service = new PublishService(prisma, repo);
      await expect(service.publishDraft('diag-1', 'user-1', 1)).rejects.toThrow('DRAFT_NOT_FOUND');
    });

    it('throws OPTIMISTIC_CONCURRENCY_CONFLICT when revisionNumber does not match', async () => {
      const repo: any = { findDraftByDiagramId: vi.fn().mockResolvedValue({ id: 'draft-1', revisionNumber: 4 }) };
      const service = new PublishService(prisma, repo);
      await expect(service.publishDraft('diag-1', 'user-1', 3)).rejects.toThrow('OPTIMISTIC_CONCURRENCY_CONFLICT');
    });

    it('publishes draft, resets reviewState to UNCHANGED, and updates diagram baseline', async () => {
      const repo: any = { findDraftByDiagramId: vi.fn().mockResolvedValue({ id: 'draft-2', revisionNumber: 2 }) };
      prisma.__tx.diagramVersion.update.mockResolvedValue({
        id: 'draft-2',
        status: 'PUBLISHED',
        versionNumber: 2,
      });
      prisma.__tx.schemaTable.findMany.mockResolvedValue([{ id: 't1' }, { id: 't2' }]);

      const service = new PublishService(prisma, repo);
      const published = await service.publishDraft('diag-1', 'user-9', 2);

      expect(published.status).toBe('PUBLISHED');
      expect(prisma.__tx.schemaTable.updateMany).toHaveBeenCalledWith({
        where: { versionId: 'draft-2' },
        data: { reviewState: 'UNCHANGED' },
      });
      expect(prisma.__tx.schemaColumn.updateMany).toHaveBeenCalledWith({
        where: { tableId: { in: ['t1', 't2'] } },
        data: { reviewState: 'UNCHANGED' },
      });
      expect(prisma.__tx.diagram.update).toHaveBeenCalledWith({
        where: { id: 'diag-1' },
        data: { latestPublishedVersionId: 'draft-2', activeDraftVersionId: null },
      });
    });
  });

  describe('DiagramMapper versionTag formatting', () => {
    const base = {
      id: 'd1',
      projectId: 'p1',
      name: 'Core',
      description: null,
      activeDraftVersionId: 'v2',
      nodesData: null,
      viewportX: 0,
      viewportY: 0,
      viewportZoom: 1,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-02T00:00:00Z'),
      updatedBy: 'u1',
      updatedByUser: { name: 'Alice' },
    };

    it('returns "Draft" for initial unpublished v1 diagram', () => {
      const res = DiagramMapper.toResponse({
        ...base,
        latestPublishedVersionId: 'v1',
        dslText: 'Table users { id uuid [pk] }',
        publishedDslText: null,
        versions: [{ id: 'v1', versionNumber: 1 }],
      });
      expect(res.versionTag).toBe('Draft');
    });

    it('returns "v2.0" when dslText matches publishedDslText', () => {
      const dsl = 'Table users { id uuid [pk] }';
      const res = DiagramMapper.toResponse({
        ...base,
        latestPublishedVersionId: 'v2',
        dslText: dsl,
        publishedDslText: dsl,
        versions: [{ id: 'v1', versionNumber: 1 }, { id: 'v2', versionNumber: 2 }],
      });
      expect(res.versionTag).toBe('v2.0');
    });

    it('returns "v2.0 (Draft)" when draft differs from publishedDslText', () => {
      const res = DiagramMapper.toResponse({
        ...base,
        latestPublishedVersionId: 'v2',
        dslText: 'Table users { id uuid [pk]\n email varchar }',
        publishedDslText: 'Table users { id uuid [pk] }',
        versions: [{ id: 'v1', versionNumber: 1 }, { id: 'v2', versionNumber: 2 }],
      });
      expect(res.versionTag).toBe('v2.0 (Draft)');
    });
  });

  describe('DiagramRepository version history & legacy reconstruction', () => {
    it('reconstructs legacy version DSL preserving relationship direction and optionality', async () => {
      prisma.diagramVersion.findFirst.mockResolvedValue({
        id: 'ver-legacy',
        dslText: null,
        publishedByUser: { name: 'Alice', email: 'alice@acme.com' },
      });
      prisma.schemaTable.findMany.mockResolvedValue([
        {
          name: 'users',
          color: '#2563eb',
          columns: [
            { name: 'id', datatype: 'UUID', primaryKey: true, nullable: false, uniqueKey: true, defaultValue: null, note: null },
          ],
        },
        {
          name: 'orders',
          color: '#dc2626',
          columns: [
            { name: 'user_id', datatype: 'UUID', primaryKey: false, nullable: true, uniqueKey: false, defaultValue: null, note: 'FK' },
          ],
        },
      ]);
      prisma.schemaNote.findMany.mockResolvedValue([
        { title: 'Arch', color: '#d97706', markdown: 'Check notes' },
      ]);
      prisma.schemaRelationship.findMany.mockResolvedValue([
        {
          relationshipType: 'MANY_TO_ONE',
          leftOptional: true,
          rightOptional: false,
          sourceTable: { name: 'orders' },
          sourceColumn: { name: 'user_id' },
          targetTable: { name: 'users' },
          targetColumn: { name: 'id' },
        },
      ]);

      const repo = new DiagramRepository(prisma);
      const version = await repo.findVersionById('ver-legacy');

      expect(version.dslText).toContain('Table users');
      expect(version.dslText).toContain('Ref: orders.user_id ?> users.id');
      expect(version.dslText).toContain('Note "Arch"');
      expect(prisma.diagramVersion.update).toHaveBeenCalledWith({
        where: { id: 'ver-legacy' },
        data: { dslText: expect.stringContaining('Ref: orders.user_id ?> users.id') },
      });
    });

    it('DiagramRepository.publish skips publishing when dslText equals publishedDslText', async () => {
      const existing = {
        id: 'diag-1',
        activeDraftVersionId: 'draft-2',
        dslText: 'Table a { id int [pk] }',
        publishedDslText: 'Table a { id int [pk] }',
        versions: [{ id: 'v1' }, { id: 'draft-2' }],
      };
      prisma.__tx.diagram.findUniqueOrThrow.mockResolvedValue(existing);

      const repo = new DiagramRepository(prisma);
      const res = await repo.publish('diag-1', 'user-1');

      expect(res).toEqual(existing);
      expect(prisma.__tx.diagramVersion.update).not.toHaveBeenCalled();
    });

    it('DiagramRepository.publish promotes draft to PUBLISHED and creates next DRAFT', async () => {
      prisma.__tx.diagram.findUniqueOrThrow.mockResolvedValue({
        id: 'diag-1',
        activeDraftVersionId: 'draft-2',
        dslText: 'Table users { id int [pk] }',
        publishedDslText: null,
        versions: [{ id: 'v1' }, { id: 'draft-2' }],
      });
      prisma.__tx.diagramVersion.update.mockResolvedValue({ id: 'draft-2', status: 'PUBLISHED' });
      prisma.__tx.diagramVersion.create.mockResolvedValue({ id: 'draft-3', versionNumber: 3, status: 'DRAFT' });
      prisma.__tx.diagram.update.mockResolvedValue({
        id: 'diag-1',
        latestPublishedVersionId: 'draft-2',
        activeDraftVersionId: 'draft-3',
      });

      const repo = new DiagramRepository(prisma);
      const res = await repo.publish('diag-1', 'user-1');

      expect(res.latestPublishedVersionId).toBe('draft-2');
      expect(res.activeDraftVersionId).toBe('draft-3');
      expect(prisma.__tx.diagramVersion.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          diagramId: 'diag-1',
          versionNumber: 3,
          status: 'DRAFT',
          basedOnVersionId: 'draft-2',
          createdBy: 'user-1',
        }),
      });
    });

    it('DiagramRepository.create creates only v1 DRAFT without an empty published v1', async () => {
      prisma.__tx.diagram.create.mockResolvedValue({ id: 'diag-new', projectId: 'proj-1', name: 'Core' });
      prisma.__tx.diagramVersion.create.mockResolvedValue({ id: 'draft-v1', versionNumber: 1, status: 'DRAFT' });
      prisma.__tx.diagram.update.mockResolvedValue({
        id: 'diag-new',
        latestPublishedVersionId: null,
        activeDraftVersionId: 'draft-v1',
        versions: [{ id: 'draft-v1', versionNumber: 1, status: 'DRAFT' }],
      });

      const repo = new DiagramRepository(prisma);
      const created = await repo.create('proj-1', 'Core', undefined, 'user-1');

      expect(prisma.__tx.diagramVersion.create).toHaveBeenCalledTimes(1);
      expect(prisma.__tx.diagramVersion.create).toHaveBeenCalledWith({
        data: {
          diagramId: 'diag-new',
          versionNumber: 1,
          status: 'DRAFT',
          basedOnVersionId: null,
          createdBy: 'user-1',
        },
      });
      expect(prisma.__tx.diagram.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'diag-new' },
          data: { latestPublishedVersionId: null, activeDraftVersionId: 'draft-v1' },
        }),
      );
      expect(created.latestPublishedVersionId).toBeNull();
    });

    it('DiagramRepository.publish stores optional versionNote on first publish (v1)', async () => {
      prisma.__tx.diagram.findUniqueOrThrow.mockResolvedValue({
        id: 'diag-1',
        activeDraftVersionId: 'draft-v1',
        dslText: 'Table users { id int [pk] }',
        publishedDslText: null,
        versions: [{ id: 'draft-v1', versionNumber: 1, status: 'DRAFT' }],
      });
      prisma.__tx.diagramVersion.update.mockResolvedValue({ id: 'draft-v1', versionNumber: 1, status: 'PUBLISHED' });
      prisma.__tx.diagramVersion.create.mockResolvedValue({ id: 'draft-v2', versionNumber: 2, status: 'DRAFT' });
      prisma.__tx.diagram.update.mockResolvedValue({
        id: 'diag-1',
        latestPublishedVersionId: 'draft-v1',
        activeDraftVersionId: 'draft-v2',
      });

      const repo = new DiagramRepository(prisma);
      await repo.publish('diag-1', 'user-1', '  Initial user schema  ');

      expect(prisma.__tx.diagramVersion.update).toHaveBeenCalledWith({
        where: { id: 'draft-v1' },
        data: expect.objectContaining({
          status: 'PUBLISHED',
          versionNote: 'Initial user schema',
          dslText: 'Table users { id int [pk] }',
        }),
      });
      expect(prisma.__tx.diagramVersion.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          versionNumber: 2,
          status: 'DRAFT',
          basedOnVersionId: 'draft-v1',
        }),
      });
    });

    it('DiagramRepository.publish skips initial publish when dslText is empty', async () => {
      const existing = {
        id: 'diag-1',
        activeDraftVersionId: 'draft-v1',
        dslText: '   ',
        publishedDslText: null,
        versions: [{ id: 'draft-v1', versionNumber: 1, status: 'DRAFT' }],
      };
      prisma.__tx.diagram.findUniqueOrThrow.mockResolvedValue(existing);

      const repo = new DiagramRepository(prisma);
      const res = await repo.publish('diag-1', 'user-1', 'empty');

      expect(res).toEqual(existing);
      expect(prisma.__tx.diagramVersion.update).not.toHaveBeenCalled();
    });
  });
});
