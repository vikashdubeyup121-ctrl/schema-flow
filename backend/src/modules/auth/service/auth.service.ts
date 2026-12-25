import { User, PrismaClient } from '@prisma/client';
import { JwtService } from './jwt.service';
import { RefreshTokenService } from './refreshToken.service';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export class AuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly jwtService: JwtService,
    private readonly refreshTokenService: RefreshTokenService
  ) {}

  async findOrCreateUser(email: string, name: string, pictureUrl?: string): Promise<User> {
    const normalizedEmail = email.trim().toLowerCase();
    let user = await this.prisma.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
    });
    if (!user) {
      user = await this.prisma.user.create({
        data: { email: normalizedEmail, name, pictureUrl },
      });
    }
    return user;
  }

  async login(user: User): Promise<AuthTokens> {
    await this.claimPendingInvites(user);
    const accessToken = this.jwtService.sign({ userId: user.id, email: user.email });
    const refreshToken = await this.refreshTokenService.createToken(user.id);
    return { accessToken, refreshToken };
  }

  private async claimPendingInvites(user: User): Promise<void> {
    try {
      const pendingInvites = await this.prisma.projectInvite.findMany({
        where: { email: { equals: user.email.trim().toLowerCase(), mode: 'insensitive' } },
      });
      if (pendingInvites.length === 0) return;

      await this.prisma.$transaction(async (tx) => {
        for (const invite of pendingInvites) {
          await tx.projectMember.upsert({
            where: {
              projectId_userId: { projectId: invite.projectId, userId: user.id },
            },
            create: {
              projectId: invite.projectId,
              userId: user.id,
              role: invite.role,
            },
            update: {},
          });
        }

        await tx.projectInvite.deleteMany({
          where: { id: { in: pendingInvites.map((i) => i.id) } },
        });
      });
    } catch (err) {
      console.error('[AuthService] Failed to claim pending invites:', err);
    }
  }
  
  async refreshSession(oldRefreshToken: string): Promise<AuthTokens | null> {
    const userId = await this.refreshTokenService.verifyToken(oldRefreshToken);
    if (!userId) {
      return null;
    }
    
    await this.refreshTokenService.revokeToken(oldRefreshToken);
    
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return null;
    
    return this.login(user);
  }
  
  async logout(refreshToken: string): Promise<void> {
    await this.refreshTokenService.revokeToken(refreshToken);
  }
}
