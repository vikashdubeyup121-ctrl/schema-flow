import { PrismaClient, Project } from '@prisma/client';

export class ProjectRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(ownerId: string, name: string, description?: string): Promise<Project> {
    return this.prisma.project.create({
      data: {
        ownerId,
        name,
        description,
        members: {
          create: {
            userId: ownerId,
            role: 'OWNER',
          },
        },
      },
    });
  }

  async findById(id: string): Promise<any> {
    return this.prisma.project.findFirst({
      where: { id, deletedAt: null },
      include: {
        members: true,
        domainAccess: true,
        owner: { select: { id: true, name: true, email: true } },
      },
    });
  }

  private buildAccessibleWhere(userId: string, userDomain?: string | null, query?: string) {
    const orConditions: any[] = [
      { ownerId: userId },
      { members: { some: { userId } } },
    ];
    if (userDomain) {
      orConditions.push({ domainAccess: { some: { domain: userDomain } } });
    }

    const where: any = {
      deletedAt: null,
      OR: orConditions,
    };

    if (query) {
      where.name = { contains: query, mode: 'insensitive' };
    }

    return where;
  }

  async findByOwner(userId: string, skip: number, take: number, userDomain?: string | null): Promise<any[]> {
    return this.prisma.project.findMany({
      where: this.buildAccessibleWhere(userId, userDomain),
      orderBy: { updatedAt: 'desc' },
      skip,
      take,
      include: {
        members: { where: { userId }, select: { role: true } },
        ...(userDomain ? { domainAccess: { where: { domain: userDomain }, select: { role: true } } } : {}),
        _count: {
          select: { diagrams: { where: { deletedAt: null } } },
        },
      },
    });
  }

  async searchByOwner(userId: string, query: string, skip: number, take: number, userDomain?: string | null): Promise<any[]> {
    return this.prisma.project.findMany({
      where: this.buildAccessibleWhere(userId, userDomain, query),
      orderBy: { updatedAt: 'desc' },
      skip,
      take,
      include: {
        members: { where: { userId }, select: { role: true } },
        ...(userDomain ? { domainAccess: { where: { domain: userDomain }, select: { role: true } } } : {}),
        _count: {
          select: { diagrams: { where: { deletedAt: null } } },
        },
      },
    });
  }

  async update(id: string, data: { name?: string; description?: string }): Promise<Project> {
    return this.prisma.project.update({
      where: { id },
      data,
    });
  }

  async softDelete(id: string): Promise<Project> {
    return this.prisma.$transaction(async (tx) => {
      return tx.project.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
    });
  }

  async countByOwner(userId: string, userDomain?: string | null): Promise<number> {
    return this.prisma.project.count({
      where: this.buildAccessibleWhere(userId, userDomain),
    });
  }

  // ── Members ──────────────────────────────────────────────────────────────────

  async addMember(projectId: string, userId: string, role: 'EDITOR' | 'VIEWER') {
    return this.prisma.projectMember.create({
      data: { projectId, userId, role },
      include: { user: { select: { id: true, name: true, email: true, pictureUrl: true } } },
    });
  }

  async getMembers(projectId: string) {
    return this.prisma.projectMember.findMany({
      where: { projectId },
      include: { user: { select: { id: true, name: true, email: true, pictureUrl: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async removeMember(projectId: string, userId: string) {
    return this.prisma.projectMember.delete({
      where: { projectId_userId: { projectId, userId } },
    });
  }

  async updateMemberRole(projectId: string, userId: string, role: 'EDITOR' | 'VIEWER') {
    return this.prisma.projectMember.update({
      where: { projectId_userId: { projectId, userId } },
      data: { role },
    });
  }

  // ── Pending email invites ────────────────────────────────────────────────────

  async createInvite(projectId: string, email: string, role: 'EDITOR' | 'VIEWER', invitedBy: string) {
    return this.prisma.projectInvite.create({
      data: { projectId, email, role, invitedBy },
    });
  }

  async getInvites(projectId: string) {
    return this.prisma.projectInvite.findMany({
      where: { projectId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findInviteById(projectId: string, inviteId: string) {
    return this.prisma.projectInvite.findFirst({
      where: { id: inviteId, projectId },
    });
  }

  async updateInviteRole(inviteId: string, role: 'EDITOR' | 'VIEWER') {
    return this.prisma.projectInvite.update({
      where: { id: inviteId },
      data: { role },
    });
  }

  async removeInvite(inviteId: string) {
    return this.prisma.projectInvite.delete({
      where: { id: inviteId },
    });
  }

  // ── Domain-based sharing ─────────────────────────────────────────────────────

  async createDomainAccess(projectId: string, domain: string, role: 'EDITOR' | 'VIEWER') {
    return this.prisma.projectDomainAccess.create({
      data: { projectId, domain, role },
    });
  }

  async getDomainAccess(projectId: string) {
    return this.prisma.projectDomainAccess.findMany({
      where: { projectId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findDomainAccessById(projectId: string, domainId: string) {
    return this.prisma.projectDomainAccess.findFirst({
      where: { id: domainId, projectId },
    });
  }

  async updateDomainAccessRole(domainId: string, role: 'EDITOR' | 'VIEWER') {
    return this.prisma.projectDomainAccess.update({
      where: { id: domainId },
      data: { role },
    });
  }

  async removeDomainAccess(domainId: string) {
    return this.prisma.projectDomainAccess.delete({
      where: { id: domainId },
    });
  }

  // ── Users ────────────────────────────────────────────────────────────────────

  async findUserByEmail(email: string) {
    return this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
  }

  async findUserById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true },
    });
  }
}
