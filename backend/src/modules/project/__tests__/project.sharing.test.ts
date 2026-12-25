import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ProjectService } from '../service/project.service';
import { AuthService } from '../../auth/service/auth.service';
import {
  isBlockedPublicDomain,
  isValidDomain,
  normalizeDomain,
  extractEmailDomain,
} from '../constants/blocked-domains';

describe('Project Sharing (Pending Emails + Company Domains)', () => {
  let repo: any;
  let emailService: any;
  let service: ProjectService;

  beforeEach(() => {
    repo = {
      findById: vi.fn(),
      findUserByEmail: vi.fn(),
      findUserById: vi.fn(),
      addMember: vi.fn(),
      createInvite: vi.fn(),
      getInvites: vi.fn(),
      findInviteById: vi.fn(),
      updateInviteRole: vi.fn(),
      removeInvite: vi.fn(),
      createDomainAccess: vi.fn(),
      getDomainAccess: vi.fn(),
      findDomainAccessById: vi.fn(),
      updateDomainAccessRole: vi.fn(),
      removeDomainAccess: vi.fn(),
      findByOwner: vi.fn().mockResolvedValue([]),
      searchByOwner: vi.fn().mockResolvedValue([]),
      countByOwner: vi.fn().mockResolvedValue(0),
    };
    emailService = {
      sendProjectInvite: vi.fn().mockResolvedValue({ sent: true }),
    };
    service = new ProjectService(repo, emailService);
  });

  describe('Domain validation & public domain blocklist', () => {
    it('normalizes urls, @ prefixes, and casing', () => {
      expect(normalizeDomain('https://@Acme.COM/team')).toBe('acme.com');
      expect(extractEmailDomain('  Alice@Acme.IO ')).toBe('acme.io');
    });

    it('blocks common public email providers', () => {
      for (const d of ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'proton.me']) {
        expect(isBlockedPublicDomain(d)).toBe(true);
      }
      expect(isBlockedPublicDomain('acme.com')).toBe(false);
    });

    it('validates domain syntax', () => {
      expect(isValidDomain('acme.com')).toBe(true);
      expect(isValidDomain('eng.acme.co.uk')).toBe(true);
      expect(isValidDomain('not-a-domain')).toBe(false);
    });
  });

  describe('Pending email invites & active members', () => {
    const ownedProject = {
      id: 'proj-1',
      name: 'Zomato Core',
      ownerId: 'owner-1',
      members: [],
      domainAccess: [],
    };

    it('adds existing DB user as ACTIVE member and sends email', async () => {
      repo.findById.mockResolvedValue(ownedProject);
      repo.findUserById.mockResolvedValue({ id: 'owner-1', name: 'Vinay' });
      repo.findUserByEmail.mockResolvedValue({ id: 'user-2', email: 'teammate@acme.com' });
      repo.addMember.mockResolvedValue({ id: 'm1', userId: 'user-2', role: 'EDITOR' });

      const res = await service.addMember('owner-1', 'proj-1', 'Teammate@Acme.com', 'EDITOR');

      expect(res.status).toBe('ACTIVE');
      expect(res.emailSent).toBe(true);
      expect(repo.addMember).toHaveBeenCalledWith('proj-1', 'user-2', 'EDITOR');
      expect(emailService.sendProjectInvite).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'teammate@acme.com', isNewUser: false }),
      );
    });

    it('stores PENDING invite for unregistered email without failing', async () => {
      repo.findById.mockResolvedValue(ownedProject);
      repo.findUserById.mockResolvedValue({ id: 'owner-1', name: 'Vinay' });
      repo.findUserByEmail.mockResolvedValue(null);
      repo.createInvite.mockResolvedValue({
        id: 'inv-1',
        projectId: 'proj-1',
        email: 'newbie@acme.com',
        role: 'VIEWER',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.addMember('owner-1', 'proj-1', 'Newbie@Acme.com', 'VIEWER');

      expect(res.status).toBe('PENDING');
      expect(res.email).toBe('newbie@acme.com');
      expect(repo.createInvite).toHaveBeenCalledWith('proj-1', 'newbie@acme.com', 'VIEWER', 'owner-1');
      expect(emailService.sendProjectInvite).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'newbie@acme.com', isNewUser: true }),
      );
    });

    it('rejects inviting invalid email or project owner', async () => {
      repo.findById.mockResolvedValue(ownedProject);
      await expect(service.addMember('owner-1', 'proj-1', 'bad-email', 'EDITOR')).rejects.toThrow('INVALID_EMAIL');

      repo.findUserByEmail.mockResolvedValue({ id: 'owner-1', email: 'owner@acme.com' });
      await expect(service.addMember('owner-1', 'proj-1', 'owner@acme.com', 'EDITOR')).rejects.toThrow(
        'CANNOT_INVITE_OWNER',
      );
    });
  });

  describe('Company domain access', () => {
    const ownedProject = {
      id: 'proj-1',
      name: 'Zomato Core',
      ownerId: 'owner-1',
      members: [],
      domainAccess: [{ id: 'dom-1', domain: 'acme.com', role: 'EDITOR' }],
    };

    it('blocks public domains like gmail.com', async () => {
      repo.findById.mockResolvedValue(ownedProject);
      await expect(service.addDomainAccess('owner-1', 'proj-1', 'gmail.com', 'VIEWER')).rejects.toThrow(
        'PUBLIC_DOMAIN_NOT_ALLOWED',
      );
    });

    it('grants access to users matching allowed company domain', async () => {
      repo.findById.mockResolvedValue(ownedProject);
      const result = await service.findById('stranger-id', 'proj-1', 'EDITOR', 'alex@acme.com');
      expect(result.myRole).toBe('EDITOR');
    });

    it('denies access when domain role is VIEWER and EDITOR is required', async () => {
      repo.findById.mockResolvedValue({
        ...ownedProject,
        domainAccess: [{ id: 'dom-1', domain: 'acme.com', role: 'VIEWER' }],
      });
      await expect(service.findById('stranger-id', 'proj-1', 'EDITOR', 'alex@acme.com')).rejects.toThrow('FORBIDDEN');
    });

    it('passes user domain to list() so domain-shared projects appear in project list', async () => {
      repo.findUserById.mockResolvedValue({ id: 'u5', email: 'dev@acme.com' });
      await service.list('u5', 1, 20);
      expect(repo.findByOwner).toHaveBeenCalledWith('u5', 0, 20, 'acme.com');
      expect(repo.countByOwner).toHaveBeenCalledWith('u5', 'acme.com');
    });
  });

  describe('AuthService pending invite auto-claim on login', () => {
    it('promotes matching pending invites to ProjectMember and deletes invites on login', async () => {
      const tx: any = {
        projectMember: { upsert: vi.fn() },
        projectInvite: { deleteMany: vi.fn() },
      };
      const prisma: any = {
        projectInvite: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'inv-1', projectId: 'p1', email: 'new@acme.com', role: 'EDITOR' },
            { id: 'inv-2', projectId: 'p2', email: 'new@acme.com', role: 'VIEWER' },
          ]),
        },
        $transaction: vi.fn(async (fn: any) => fn(tx)),
      };
      const jwtService: any = { sign: vi.fn().mockReturnValue('access-jwt') };
      const refreshService: any = { createToken: vi.fn().mockResolvedValue('refresh-tok') };

      const authService = new AuthService(prisma, jwtService, refreshService);
      const tokens = await authService.login({
        id: 'u-new',
        email: 'New@Acme.com',
        name: 'New User',
        pictureUrl: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      expect(tokens.accessToken).toBe('access-jwt');
      expect(tx.projectMember.upsert).toHaveBeenCalledTimes(2);
      expect(tx.projectInvite.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['inv-1', 'inv-2'] } },
      });
    });
  });
});
