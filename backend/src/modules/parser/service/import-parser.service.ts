import { IParserPlugin } from '../plugins/IParserPlugin';
import { PrismaParserPlugin } from '../plugins/PrismaParserPlugin';
import { PostgresParserPlugin } from '../plugins/PostgresParserPlugin';
import { MongoDbParserPlugin } from '../plugins/MongoDbParserPlugin';
import { prisma } from '../../../infrastructure/db';
import { Prisma } from '@prisma/client';
import { DiagramService } from '../../diagram/service/diagram.service';
import { DiagramRepository } from '../../diagram/repository/diagram.repository';
import { ProjectService } from '../../project/service/project.service';
import { ProjectRepository } from '../../project/repository/project.repository';

export class ImportParserService {
  private plugins: Map<string, IParserPlugin>;
  private readonly diagramService: DiagramService;

  constructor(diagramService?: DiagramService) {
    this.plugins = new Map<string, IParserPlugin>();
    this.registerPlugin(new PrismaParserPlugin());
    this.registerPlugin(new PostgresParserPlugin());
    this.registerPlugin(new MongoDbParserPlugin());

    const projectService = new ProjectService(new ProjectRepository(prisma));
    this.diagramService = diagramService ?? new DiagramService(new DiagramRepository(prisma), projectService);
  }

  private registerPlugin(plugin: IParserPlugin) {
    this.plugins.set(plugin.id, plugin);
  }

  getPlugins() {
    return Array.from(this.plugins.values()).map((p) => ({
      id: p.id,
      name: p.name,
      importCommand: p.getImportCommand(),
      troubleshootingGuide: p.getTroubleshootingGuide(),
    }));
  }

  async parseAndImport(
    userId: string,
    diagramId: string,
    pluginId: string,
    content: string,
    action: 'append' | 'replace'
  ): Promise<{ dslText: string }> {
    // Enforce authorization (must be OWNER or EDITOR on the parent project)
    const diagram = await this.diagramService.get(userId, diagramId, 'EDITOR');

    const plugin = this.plugins.get(pluginId);
    if (!plugin) {
      throw new Error(`Parser plugin '${pluginId}' not found.`);
    }

    if (content.length > 1000000) {
      throw new Error('Payload too large. Please import a schema smaller than 1MB.');
    }

    const parsedDsl = await plugin.parse(content);

    let finalDsl = parsedDsl;
    if (action === 'append' && diagram.dslText) {
      finalDsl = diagram.dslText + '\n\n// --- Imported Content ---\n\n' + parsedDsl;
    }

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.importHistory.create({
        data: {
          diagramId,
          pluginId,
          rawContent: content,
        },
      });

      await tx.diagram.update({
        where: { id: diagramId },
        data: {
          dslText: finalDsl,
          updatedBy: userId,
          version: { increment: 1 },
        },
      });
    });

    return { dslText: finalDsl };
  }
}
