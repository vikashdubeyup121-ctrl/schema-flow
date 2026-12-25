import { SchemaRepository, SchemaData } from '../repository/schema.repository';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';
import { ProjectService } from '../../project/service/project.service';
import { ProjectRepository } from '../../project/repository/project.repository';

export class SchemaService {
  private readonly projectService: ProjectService;

  constructor(
    private readonly schemaRepository: SchemaRepository,
    private readonly prisma: PrismaClient,
    projectService?: ProjectService
  ) {
    this.projectService = projectService ?? new ProjectService(new ProjectRepository(prisma));
  }

  async getSchema(userId: string, versionId: string): Promise<SchemaData> {
    const version = await this.schemaRepository.getVersion(versionId);
    if (!version) {
      throw new Error('VERSION_NOT_FOUND');
    }

    const diagram = await this.prisma.diagram.findUnique({
      where: { id: version.diagramId },
      include: { project: true },
    });

    if (!diagram) {
      throw new Error('FORBIDDEN');
    }

    if (diagram.project.ownerId !== userId) {
      await this.projectService.findById(userId, diagram.projectId, 'VIEWER');
    }

    return this.schemaRepository.loadSchema(versionId);
  }

  async applyPatch(userId: string, versionId: string, operations: any[]): Promise<SchemaData> {
    const version = await this.schemaRepository.getVersion(versionId);
    if (!version) throw new Error('VERSION_NOT_FOUND');

    if (version.status !== 'DRAFT') {
      throw new Error('CANNOT_MUTATE_PUBLISHED_VERSION');
    }

    const diagram = await this.prisma.diagram.findUnique({
      where: { id: version.diagramId },
      include: { project: true },
    });

    if (!diagram) {
      throw new Error('FORBIDDEN');
    }

    if (diagram.project.ownerId !== userId) {
      await this.projectService.findById(userId, diagram.projectId, 'EDITOR');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const op of operations) {
        if (op.type === 'CREATE_TABLE') {
          await tx.schemaTable.create({
            data: {
              versionId,
              lineageId: randomUUID(),
              name: op.payload.name,
              x: op.payload.x || 0,
              y: op.payload.y || 0,
              reviewState: 'CREATED',
            },
          });
        }
      }
    });

    return this.schemaRepository.loadSchema(versionId);
  }
}
