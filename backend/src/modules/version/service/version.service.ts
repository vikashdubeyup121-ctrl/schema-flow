import { PrismaClient } from '@prisma/client';
import { DraftService } from './draft.service';
import { PublishService } from './publish.service';
import { VersionRepository } from '../repository/version.repository';
import { ProjectService } from '../../project/service/project.service';
import { ProjectRepository } from '../../project/repository/project.repository';

export class VersionService {
  private readonly projectService: ProjectService;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly versionRepository: VersionRepository,
    private readonly draftService: DraftService,
    private readonly publishService: PublishService,
    projectService?: ProjectService
  ) {
    this.projectService = projectService ?? new ProjectService(new ProjectRepository(prisma));
  }

  private async authorize(
    userId: string,
    diagramId: string,
    requiredRole: 'OWNER' | 'EDITOR' | 'VIEWER' = 'VIEWER'
  ) {
    const diagram = await this.prisma.diagram.findUnique({
      where: { id: diagramId },
      include: { project: true },
    });
    if (!diagram) throw new Error('DIAGRAM_NOT_FOUND');
    if (diagram.project.ownerId === userId) return diagram;
    await this.projectService.findById(userId, diagram.projectId, requiredRole);
    return diagram;
  }

  async getVersionHistory(userId: string, diagramId: string) {
    await this.authorize(userId, diagramId, 'VIEWER');
    return this.versionRepository.getVersionHistory(diagramId);
  }

  async createDraft(userId: string, diagramId: string) {
    await this.authorize(userId, diagramId, 'EDITOR');
    return this.draftService.createDraft(diagramId, userId);
  }

  async discardDraft(userId: string, diagramId: string) {
    await this.authorize(userId, diagramId, 'EDITOR');
    await this.draftService.discardDraft(diagramId);
  }

  async publishDraft(userId: string, diagramId: string, revisionNumber: number, versionNote?: string) {
    await this.authorize(userId, diagramId, 'EDITOR');
    return versionNote !== undefined
      ? this.publishService.publishDraft(diagramId, userId, revisionNumber, versionNote)
      : this.publishService.publishDraft(diagramId, userId, revisionNumber);
  }

  async getReviewSummary(userId: string, versionId: string) {
    const version = await this.prisma.diagramVersion.findUnique({ where: { id: versionId } });
    if (!version) throw new Error('VERSION_NOT_FOUND');
    await this.authorize(userId, version.diagramId, 'VIEWER');

    // Naive summary logic based on reviewState counts
    const [tablesCreated, tablesModified, tablesDeleted] = await Promise.all([
      this.prisma.schemaTable.count({ where: { versionId, reviewState: 'CREATED' } }),
      this.prisma.schemaTable.count({ where: { versionId, reviewState: 'MODIFIED' } }),
      this.prisma.schemaTable.count({ where: { versionId, reviewState: 'DELETED' } }),
    ]);

    const columnsCreated = await this.prisma.schemaColumn.count({
      where: {
        table: { versionId },
        reviewState: 'CREATED',
      },
    });

    return {
      summary: {
        tablesCreated,
        tablesModified,
        tablesDeleted,
        columnsCreated,
      }
    };
  }
}
