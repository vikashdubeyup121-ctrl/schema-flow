import { ProjectRepository } from '../repository/project.repository';
import { CreateProjectDto, UpdateProjectDto } from '../dto/project.dto';
import { Project } from '@prisma/client';
import { EmailService } from '../../notification/email.service';
import { config } from '../../../config/app';
import {
  extractEmailDomain,
  isBlockedPublicDomain,
  isValidDomain,
  normalizeDomain,
  normalizeEmail,
} from '../constants/blocked-domains';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ROLE_RANK: Record<'VIEWER' | 'EDITOR' | 'OWNER', number> = {
  VIEWER: 1,
  EDITOR: 2,
  OWNER: 3,
};

export class ProjectService {
  private readonly emailService: EmailService;

  constructor(
    private readonly projectRepository: ProjectRepository,
    emailService?: EmailService
  ) {
    this.emailService = emailService ?? new EmailService();
  }

  async create(ownerId: string, dto: CreateProjectDto): Promise<Project> {
    const count = await this.projectRepository.countByOwner(ownerId);
    if (count >= 100) {
      throw new Error('PROJECT_LIMIT_REACHED');
    }
    return this.projectRepository.create(ownerId, dto.name, dto.description);
  }

  async findById(
    userId: string,
    id: string,
    requiredRole: 'OWNER' | 'EDITOR' | 'VIEWER' = 'VIEWER',
    userEmail?: string
  ): Promise<any> {
    const project = await this.projectRepository.findById(id);
    if (!project) {
      throw new Error('PROJECT_NOT_FOUND');
    }

    if (project.ownerId === userId) {
      return { ...project, myRole: 'OWNER' };
    }

    let effectiveRole: 'OWNER' | 'EDITOR' | 'VIEWER' | null = null;

    const member = project.members.find((m: any) => m.userId === userId);
    if (member) {
      effectiveRole = member.role;
    }

    // Check domain-based access when there are domain rules configured
    if (project.domainAccess?.length > 0 && effectiveRole !== 'EDITOR' && effectiveRole !== 'OWNER') {
      let emailToCheck = userEmail;
      if (!emailToCheck) {
        const user = await this.projectRepository.findUserById(userId);
        emailToCheck = user?.email;
      }
      const userDomain = emailToCheck ? extractEmailDomain(emailToCheck) : null;
      if (userDomain) {
        const domainRule = project.domainAccess.find((d: any) => d.domain === userDomain);
        if (domainRule) {
          if (!effectiveRole || ROLE_RANK[domainRule.role as 'VIEWER' | 'EDITOR' | 'OWNER'] > ROLE_RANK[effectiveRole]) {
            effectiveRole = domainRule.role;
          }
        }
      }
    }

    if (!effectiveRole || ROLE_RANK[effectiveRole] < ROLE_RANK[requiredRole]) {
      throw new Error('FORBIDDEN');
    }

    return { ...project, myRole: effectiveRole };
  }

  async list(userId: string, page: number = 1, limit: number = 20, search?: string, userEmail?: string) {
    const skip = (page - 1) * limit;

    let resolvedEmail = userEmail;
    if (!resolvedEmail) {
      const user = await this.projectRepository.findUserById(userId);
      resolvedEmail = user?.email;
    }
    const userDomain = resolvedEmail ? extractEmailDomain(resolvedEmail) : null;

    let projects;
    if (search) {
      projects = await this.projectRepository.searchByOwner(userId, search, skip, limit, userDomain);
    } else {
      projects = await this.projectRepository.findByOwner(userId, skip, limit, userDomain);
    }

    const enriched = projects.map((p: any) => {
      if (p.ownerId === userId) return { ...p, myRole: 'OWNER' };
      const memberRole = p.members?.[0]?.role as 'OWNER' | 'EDITOR' | 'VIEWER' | undefined;
      const domainRole = p.domainAccess?.[0]?.role as 'EDITOR' | 'VIEWER' | undefined;
      const myRole =
        memberRole && domainRole
          ? ROLE_RANK[memberRole] >= ROLE_RANK[domainRole]
            ? memberRole
            : domainRole
          : memberRole || domainRole;
      return myRole ? { ...p, myRole } : p;
    });

    const total = await this.projectRepository.countByOwner(userId, userDomain);

    return { projects: enriched, total };
  }

  async update(userId: string, id: string, dto: UpdateProjectDto): Promise<Project> {
    await this.findById(userId, id, 'EDITOR');
    return this.projectRepository.update(id, dto);
  }

  async delete(userId: string, id: string): Promise<void> {
    await this.findById(userId, id, 'OWNER');
    await this.projectRepository.softDelete(id);
  }

  // ── Member & Pending Email Invite Management ─────────────────────────────────

  async addMember(ownerId: string, projectId: string, rawEmail: string, role: 'EDITOR' | 'VIEWER') {
    const project = await this.findById(ownerId, projectId, 'OWNER');
    const email = normalizeEmail(rawEmail);

    if (!EMAIL_RE.test(email)) {
      throw new Error('INVALID_EMAIL');
    }

    const inviter = await this.projectRepository.findUserById(ownerId);
    const inviterName = inviter?.name || 'A teammate';
    const projectUrl = `${config.frontendUrl}/projects/${projectId}`;

    const user = await this.projectRepository.findUserByEmail(email);
    if (user) {
      if (user.id === ownerId) {
        throw new Error('CANNOT_INVITE_OWNER');
      }

      try {
        const member = await this.projectRepository.addMember(projectId, user.id, role);
        const emailResult = await this.emailService.sendProjectInvite({
          to: email,
          projectName: project.name,
          role,
          inviterName,
          projectUrl,
          isNewUser: false,
        });
        return { ...member, status: 'ACTIVE', emailSent: emailResult.sent };
      } catch (e: any) {
        if (e.code === 'P2002') throw new Error('USER_ALREADY_MEMBER');
        throw e;
      }
    }

    // User has not logged in yet -> store pending invite by email
    try {
      const invite = await this.projectRepository.createInvite(projectId, email, role, ownerId);
      const emailResult = await this.emailService.sendProjectInvite({
        to: email,
        projectName: project.name,
        role,
        inviterName,
        projectUrl,
        isNewUser: true,
      });
      return {
        id: invite.id,
        projectId: invite.projectId,
        email: invite.email,
        role: invite.role,
        createdAt: invite.createdAt,
        updatedAt: invite.updatedAt,
        status: 'PENDING',
        emailSent: emailResult.sent,
      };
    } catch (e: any) {
      if (e.code === 'P2002') throw new Error('EMAIL_ALREADY_INVITED');
      throw e;
    }
  }

  async getMembers(userId: string, projectId: string, userEmail?: string) {
    await this.findById(userId, projectId, 'VIEWER', userEmail);
    return this.projectRepository.getMembers(projectId);
  }

  async removeMember(ownerId: string, projectId: string, targetUserId: string) {
    const project = await this.findById(ownerId, projectId, 'OWNER');
    if (targetUserId === project.ownerId) {
      throw new Error('CANNOT_MODIFY_OWNER');
    }
    return this.projectRepository.removeMember(projectId, targetUserId);
  }

  async updateMemberRole(ownerId: string, projectId: string, targetUserId: string, role: 'EDITOR' | 'VIEWER') {
    const project = await this.findById(ownerId, projectId, 'OWNER');
    if (targetUserId === project.ownerId) {
      throw new Error('CANNOT_MODIFY_OWNER');
    }
    return this.projectRepository.updateMemberRole(projectId, targetUserId, role);
  }

  async getInvites(userId: string, projectId: string, userEmail?: string) {
    await this.findById(userId, projectId, 'VIEWER', userEmail);
    return this.projectRepository.getInvites(projectId);
  }

  async updateInviteRole(ownerId: string, projectId: string, inviteId: string, role: 'EDITOR' | 'VIEWER') {
    await this.findById(ownerId, projectId, 'OWNER');
    const invite = await this.projectRepository.findInviteById(projectId, inviteId);
    if (!invite) throw new Error('INVITE_NOT_FOUND');
    return this.projectRepository.updateInviteRole(inviteId, role);
  }

  async removeInvite(ownerId: string, projectId: string, inviteId: string) {
    await this.findById(ownerId, projectId, 'OWNER');
    const invite = await this.projectRepository.findInviteById(projectId, inviteId);
    if (!invite) throw new Error('INVITE_NOT_FOUND');
    return this.projectRepository.removeInvite(inviteId);
  }

  // ── Domain-based Sharing Management ──────────────────────────────────────────

  async getDomainAccess(userId: string, projectId: string, userEmail?: string) {
    await this.findById(userId, projectId, 'VIEWER', userEmail);
    return this.projectRepository.getDomainAccess(projectId);
  }

  async addDomainAccess(ownerId: string, projectId: string, rawDomain: string, role: 'EDITOR' | 'VIEWER') {
    await this.findById(ownerId, projectId, 'OWNER');

    const domain = normalizeDomain(rawDomain);
    if (!domain || !isValidDomain(domain)) {
      throw new Error('INVALID_DOMAIN');
    }

    if (isBlockedPublicDomain(domain)) {
      throw new Error('PUBLIC_DOMAIN_NOT_ALLOWED');
    }

    try {
      return await this.projectRepository.createDomainAccess(projectId, domain, role);
    } catch (e: any) {
      if (e.code === 'P2002') throw new Error('DOMAIN_ALREADY_SHARED');
      throw e;
    }
  }

  async updateDomainAccessRole(ownerId: string, projectId: string, domainId: string, role: 'EDITOR' | 'VIEWER') {
    await this.findById(ownerId, projectId, 'OWNER');
    const record = await this.projectRepository.findDomainAccessById(projectId, domainId);
    if (!record) throw new Error('DOMAIN_NOT_FOUND');
    return this.projectRepository.updateDomainAccessRole(domainId, role);
  }

  async removeDomainAccess(ownerId: string, projectId: string, domainId: string) {
    await this.findById(ownerId, projectId, 'OWNER');
    const record = await this.projectRepository.findDomainAccessById(projectId, domainId);
    if (!record) throw new Error('DOMAIN_NOT_FOUND');
    return this.projectRepository.removeDomainAccess(domainId);
  }
}
