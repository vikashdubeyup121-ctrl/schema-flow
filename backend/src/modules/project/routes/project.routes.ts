import { FastifyPluginAsync } from 'fastify';
import { ProjectController } from '../controller/project.controller';
import { ProjectService } from '../service/project.service';
import { ProjectRepository } from '../repository/project.repository';
import { prisma } from '../../../infrastructure/db';
import { authMiddleware } from '../../auth/middleware/auth.middleware';

export const projectRoutes: FastifyPluginAsync = async (app) => {
  const repository = new ProjectRepository(prisma);
  const service = new ProjectService(repository);
  const controller = new ProjectController(service);

  app.addHook('preHandler', authMiddleware);

  app.post('/', controller.create);
  app.get('/', controller.list);
  app.get('/:id', controller.get);
  app.patch('/:id', controller.update);
  app.delete('/:id', controller.delete);

  // Member management routes
  app.get('/:id/members', controller.getMembers);
  app.post('/:id/members', controller.addMember);
  app.put('/:id/members/:userId', controller.updateMemberRole);
  app.delete('/:id/members/:userId', controller.removeMember);

  // Pending email invite routes
  app.get('/:id/invites', controller.getInvites);
  app.put('/:id/invites/:inviteId', controller.updateInviteRole);
  app.delete('/:id/invites/:inviteId', controller.removeInvite);

  // Domain-based sharing routes
  app.get('/:id/domains', controller.getDomainAccess);
  app.post('/:id/domains', controller.addDomainAccess);
  app.put('/:id/domains/:domainId', controller.updateDomainAccessRole);
  app.delete('/:id/domains/:domainId', controller.removeDomainAccess);
};
