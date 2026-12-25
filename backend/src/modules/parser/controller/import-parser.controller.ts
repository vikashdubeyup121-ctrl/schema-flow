import { FastifyRequest, FastifyReply } from 'fastify';
import { ImportParserService } from '../service/import-parser.service';

export class ImportParserController {
  private importParserService = new ImportParserService();

  getPlugins = async (_req: FastifyRequest, reply: FastifyReply) => {
    const plugins = this.importParserService.getPlugins();
    return reply.send({ success: true, data: plugins });
  };

  importSchema = async (
    req: FastifyRequest<{
      Params: { diagramId: string };
      Body: { pluginId: string; content: string; action: 'append' | 'replace' };
    }>,
    reply: FastifyReply
  ) => {
    const user = (req as any).user;
    const { diagramId } = req.params;
    const { pluginId, content, action } = req.body || {};

    if (!pluginId || !content || !action || !['append', 'replace'].includes(action)) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Missing or invalid fields: pluginId, content, action' },
      });
    }

    try {
      const result = await this.importParserService.parseAndImport(
        user.userId,
        diagramId,
        pluginId,
        content,
        action
      );
      return reply.send({ success: true, data: result });
    } catch (error: any) {
      const status =
        error.message === 'DIAGRAM_NOT_FOUND' || error.message === 'PROJECT_NOT_FOUND'
          ? 404
          : error.message === 'FORBIDDEN'
            ? 403
            : 400;
      return reply.status(status).send({
        success: false,
        error: { code: error.message, message: error.message },
      });
    }
  };
}
