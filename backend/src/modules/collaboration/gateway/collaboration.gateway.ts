import { Server, Socket } from 'socket.io';
import { RoomService } from '../service/room.service';
import { PresenceService } from '../service/presence.service';
import { OperationService } from '../service/operation.service';
import { AuthenticatedSocket, CollaborationOperation } from '../types';
import { JwtService } from '../../auth/service/jwt.service';
import { DiagramService } from '../../diagram/service/diagram.service';
import { DiagramRepository } from '../../diagram/repository/diagram.repository';
import { ProjectService } from '../../project/service/project.service';
import { ProjectRepository } from '../../project/repository/project.repository';
import { prisma } from '../../../infrastructure/db';

export let globalIO: Server | null = null;

export class CollaborationGateway {
  private io: Server;
  private readonly jwtService: JwtService;
  private readonly diagramService: DiagramService;

  constructor(
    server: any,
    private readonly roomService: RoomService,
    private readonly presenceService: PresenceService,
    private readonly operationService: OperationService,
    diagramService?: DiagramService
  ) {
    this.jwtService = new JwtService();
    const projectService = new ProjectService(new ProjectRepository(prisma));
    this.diagramService = diagramService ?? new DiagramService(new DiagramRepository(prisma), projectService);

    this.io = new Server(server, {
      cors: { origin: '*' },
    });
    globalIO = this.io;

    // 1. Authentication Middleware (uses unified JwtService / config.jwtSecret)
    this.io.use((socket, next) => {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
      if (!token) return next(new Error('Unauthorized'));

      try {
        const decoded = this.jwtService.verify(token);
        (socket as any).user = {
          socketId: socket.id,
          userId: decoded.userId,
          connectedAt: Date.now(),
        } as AuthenticatedSocket;
        next();
      } catch {
        next(new Error('Invalid JWT'));
      }
    });

    this.initHandlers();
  }

  private initHandlers() {
    this.io.on('connection', (socket: Socket) => {
      const user = (socket as any).user as AuthenticatedSocket;

      socket.on('JOIN_DIAGRAM', async (payload: { diagramId: string }) => {
        const diagramId = payload?.diagramId;
        if (!diagramId) return;

        try {
          await this.diagramService.get(user.userId, diagramId, 'VIEWER');
        } catch (err: any) {
          socket.emit('ROOM_ERROR', { code: err?.message || 'FORBIDDEN' });
          return;
        }

        await this.roomService.joinRoom(diagramId, socket.id, user.userId);
        socket.join(diagramId);

        const presence = await this.presenceService.initializePresence(socket.id, user.userId, diagramId);
        socket.to(diagramId).emit('USER_JOINED', presence);

        const presences = await this.presenceService.getRoomPresences(diagramId);
        socket.emit('ROOM_STATE', presences);
      });

      socket.on('CURSOR_MOVE', async (payload: { diagramId: string; x: number; y: number }) => {
        const { diagramId, x, y } = payload || {};
        if (!diagramId || !socket.rooms.has(diagramId)) return;
        await this.presenceService.updateCursor(socket.id, { x, y });
        socket.to(diagramId).emit('CURSOR_UPDATED', { socketId: socket.id, userId: user.userId, x, y });
      });

      socket.on('SELECTION_CHANGE', async (payload: { diagramId: string; selectedObjectIds: string[] }) => {
        const { diagramId, selectedObjectIds } = payload || {};
        if (!diagramId || !socket.rooms.has(diagramId)) return;
        await this.presenceService.updateSelection(socket.id, selectedObjectIds);
        socket.to(diagramId).emit('SELECTION_UPDATED', { socketId: socket.id, userId: user.userId, selectedObjectIds });
      });

      socket.on('COMMAND', async (payload: { diagramId: string; operation: CollaborationOperation }) => {
        const { diagramId, operation } = payload || {};
        if (!diagramId || !operation || !socket.rooms.has(diagramId)) {
          socket.emit('ACK', { status: 'FAILED', operationId: operation?.operationId, reason: 'FORBIDDEN' });
          return;
        }

        try {
          await this.diagramService.get(user.userId, diagramId, 'EDITOR');
        } catch (err: any) {
          socket.emit('ACK', {
            status: 'FAILED',
            operationId: operation.operationId,
            reason: err?.message || 'FORBIDDEN',
          });
          return;
        }

        operation.userId = user.userId;
        const result = await this.operationService.processOperation(diagramId, operation);

        socket.emit('ACK', result);
        if (result.status === 'SUCCESS') {
          socket.to(diagramId).emit('REMOTE_COMMAND', operation);
        }
      });

      socket.on('disconnect', async () => {
        const presence = await this.presenceService.removePresence(socket.id);
        if (presence) {
          await this.roomService.leaveRoom(presence.diagramId, socket.id, user.userId);
          this.io.to(presence.diagramId).emit('USER_LEFT', { socketId: socket.id, userId: user.userId });
        }
      });
    });
  }
}
