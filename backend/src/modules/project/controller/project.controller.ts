import { FastifyRequest, FastifyReply } from 'fastify';
import { ProjectService } from '../service/project.service';
import { CreateProjectSchema, UpdateProjectSchema } from '../dto/project.dto';
import { ProjectMapper } from '../mapper/project.mapper';

const ERROR_MESSAGES: Record<string, string> = {
  INVALID_EMAIL: 'Please enter a valid email address.',
  INVALID_DOMAIN: 'Please enter a valid company domain (e.g. acme.com).',
  PUBLIC_DOMAIN_NOT_ALLOWED: 'Public email domains (like gmail.com or outlook.com) cannot be used for domain sharing. Invite individual emails instead.',
  EMAIL_ALREADY_INVITED: 'This email already has a pending invite for this project.',
  USER_ALREADY_MEMBER: 'This user is already a member of this project.',
  CANNOT_INVITE_OWNER: 'The project owner already has full access.',
  CANNOT_MODIFY_OWNER: 'The project owner role cannot be changed or removed.',
  DOMAIN_ALREADY_SHARED: 'This domain already has access to this project.',
  INVITE_NOT_FOUND: 'Invite not found.',
  DOMAIN_NOT_FOUND: 'Domain access rule not found.',
  PROJECT_NOT_FOUND: 'Project not found.',
  FORBIDDEN: 'You do not have permission to perform this action.',
};

export class ProjectController {
  constructor(private readonly projectService: ProjectService) {}

  create = async (req: FastifyRequest, reply: FastifyReply) => {
    const user = (req as any).user;
    const result = CreateProjectSchema.safeParse(req.body);
    if (!result.success) {
      return reply.status(400).send({ success: false, error: { code: 'VALIDATION_ERROR', message: result.error.issues[0].message } });
    }

    try {
      const project = await this.projectService.create(user.userId, result.data);
      reply.status(201).send({ success: true, data: ProjectMapper.toResponse(project) });
    } catch (err: any) {
      const code = err.message === 'PROJECT_LIMIT_REACHED' ? 'LIMIT_REACHED' : 'INTERNAL_ERROR';
      reply.status(400).send({ success: false, error: { code, message: err.message } });
    }
  };

  list = async (req: FastifyRequest<{ Querystring: { page?: string; limit?: string; search?: string } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    const page = parseInt(req.query.page || '1', 10);
    const limit = parseInt(req.query.limit || '20', 10);
    const search = req.query.search;

    try {
      const { projects, total } = await this.projectService.list(user.userId, page, limit, search, user.email);
      reply.send({
        success: true,
        data: projects.map(ProjectMapper.toResponse),
        pagination: { page, limit, total },
      });
    } catch (err: any) {
      reply.status(500).send({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch projects' } });
    }
  };

  get = async (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    try {
      const project = await this.projectService.findById(user.userId, req.params.id, 'VIEWER', user.email);
      reply.send({ success: true, data: ProjectMapper.toResponse(project) });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  update = async (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    const result = UpdateProjectSchema.safeParse(req.body);
    if (!result.success) {
      return reply.status(400).send({ success: false, error: { code: 'VALIDATION_ERROR', message: result.error.issues[0].message } });
    }

    try {
      const project = await this.projectService.update(user.userId, req.params.id, result.data);
      reply.send({ success: true, data: ProjectMapper.toResponse(project) });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  delete = async (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    try {
      await this.projectService.delete(user.userId, req.params.id);
      reply.send({ success: true, data: {} });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  // ── Members ──────────────────────────────────────────────────────────────────

  addMember = async (req: FastifyRequest<{ Params: { id: string }; Body: { email: string; role: 'EDITOR' | 'VIEWER' } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    const { email, role } = req.body || {};

    if (!email || !role || !['EDITOR', 'VIEWER'].includes(role)) {
      return reply.status(400).send({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid email or role' } });
    }

    try {
      const result = await this.projectService.addMember(user.userId, req.params.id, email, role);
      reply.status(201).send({ success: true, data: result });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  getMembers = async (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    try {
      const members = await this.projectService.getMembers(user.userId, req.params.id, user.email);
      reply.send({ success: true, data: members });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  removeMember = async (req: FastifyRequest<{ Params: { id: string; userId: string } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    try {
      await this.projectService.removeMember(user.userId, req.params.id, req.params.userId);
      reply.send({ success: true, data: {} });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  updateMemberRole = async (req: FastifyRequest<{ Params: { id: string; userId: string }; Body: { role: 'EDITOR' | 'VIEWER' } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    const { role } = req.body || {};

    if (!role || !['EDITOR', 'VIEWER'].includes(role)) {
      return reply.status(400).send({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid role' } });
    }

    try {
      const member = await this.projectService.updateMemberRole(user.userId, req.params.id, req.params.userId, role);
      reply.send({ success: true, data: member });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  // ── Pending Invites ──────────────────────────────────────────────────────────

  getInvites = async (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    try {
      const invites = await this.projectService.getInvites(user.userId, req.params.id, user.email);
      reply.send({ success: true, data: invites });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  updateInviteRole = async (req: FastifyRequest<{ Params: { id: string; inviteId: string }; Body: { role: 'EDITOR' | 'VIEWER' } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    const { role } = req.body || {};

    if (!role || !['EDITOR', 'VIEWER'].includes(role)) {
      return reply.status(400).send({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid role' } });
    }

    try {
      const invite = await this.projectService.updateInviteRole(user.userId, req.params.id, req.params.inviteId, role);
      reply.send({ success: true, data: invite });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  removeInvite = async (req: FastifyRequest<{ Params: { id: string; inviteId: string } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    try {
      await this.projectService.removeInvite(user.userId, req.params.id, req.params.inviteId);
      reply.send({ success: true, data: {} });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  // ── Domain Access ────────────────────────────────────────────────────────────

  getDomainAccess = async (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    try {
      const domains = await this.projectService.getDomainAccess(user.userId, req.params.id, user.email);
      reply.send({ success: true, data: domains });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  addDomainAccess = async (req: FastifyRequest<{ Params: { id: string }; Body: { domain: string; role: 'EDITOR' | 'VIEWER' } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    const { domain, role } = req.body || {};

    if (!domain || !role || !['EDITOR', 'VIEWER'].includes(role)) {
      return reply.status(400).send({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid domain or role' } });
    }

    try {
      const record = await this.projectService.addDomainAccess(user.userId, req.params.id, domain, role);
      reply.status(201).send({ success: true, data: record });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  updateDomainAccessRole = async (req: FastifyRequest<{ Params: { id: string; domainId: string }; Body: { role: 'EDITOR' | 'VIEWER' } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    const { role } = req.body || {};

    if (!role || !['EDITOR', 'VIEWER'].includes(role)) {
      return reply.status(400).send({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid role' } });
    }

    try {
      const record = await this.projectService.updateDomainAccessRole(user.userId, req.params.id, req.params.domainId, role);
      reply.send({ success: true, data: record });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  removeDomainAccess = async (req: FastifyRequest<{ Params: { id: string; domainId: string } }>, reply: FastifyReply) => {
    const user = (req as any).user;
    try {
      await this.projectService.removeDomainAccess(user.userId, req.params.id, req.params.domainId);
      reply.send({ success: true, data: {} });
    } catch (err: any) {
      this.sendError(reply, err);
    }
  };

  private sendError(reply: FastifyReply, err: any) {
    const code = err?.message || 'INTERNAL_ERROR';
    const status =
      code === 'PROJECT_NOT_FOUND' || code === 'INVITE_NOT_FOUND' || code === 'DOMAIN_NOT_FOUND' || code === 'USER_NOT_FOUND'
        ? 404
        : code === 'FORBIDDEN'
        ? 403
        : code === 'USER_ALREADY_MEMBER' || code === 'EMAIL_ALREADY_INVITED' || code === 'DOMAIN_ALREADY_SHARED'
        ? 409
        : code in ERROR_MESSAGES
        ? 400
        : 500;
    const message = ERROR_MESSAGES[code] || code;
    reply.status(status).send({ success: false, error: { code, message } });
  }
}
