import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import {
  SOCKET_EVENTS,
  type SocketAuthPayload,
  type SocketErrorPayload,
  type TypingPayload,
} from '@wa-crm/shared-types';
import { corsOrigins } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { TokenService } from '../../infrastructure/tokens/token.service';

interface SocketIdentity {
  userId: string;
  email: string;
  tenantId: string;
  role: string;
}

type AuthedSocket = Socket & { data: { identity?: SocketIdentity } };

/**
 * Tenant-scoped realtime gateway. A socket is authenticated with the same
 * short-lived access token used by the REST API and is only joined to rooms for
 * tenants where the user has an active membership.
 */
@WebSocketGateway({
  cors: { origin: corsOrigins, credentials: true },
  transports: ['websocket', 'polling'],
})
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  afterInit(): void {
    this.logger.log('Socket.IO gateway initialised');
  }

  async handleConnection(client: AuthedSocket): Promise<void> {
    try {
      const auth = client.handshake.auth as Partial<SocketAuthPayload>;
      const token = typeof auth.token === 'string' ? auth.token : undefined;
      const tenantId = typeof auth.tenantId === 'string' ? auth.tenantId : undefined;
      if (!token || !tenantId) {
        this.disconnectWithError(client, 'UNAUTHENTICATED', 'Missing socket token or tenant');
        return;
      }
      const payload = this.tokens.verifyAccess(token);
      const membership = await this.prisma.tenantMember.findFirst({
        where: {
          tenantId,
          userId: payload.sub,
          status: 'ACTIVE',
          tenant: { status: 'ACTIVE', deletedAt: null },
        },
        select: { role: true, user: { select: { email: true, status: true } } },
      });
      if (!membership || membership.user.status !== 'ACTIVE') {
        this.disconnectWithError(client, 'FORBIDDEN', 'Workspace access denied');
        return;
      }

      client.data.identity = {
        userId: payload.sub,
        email: membership.user.email,
        tenantId,
        role: membership.role,
      };
      await client.join(`tenant:${tenantId}`);
      await client.join(`user:${payload.sub}`);
      await client.join(`tenant:${tenantId}:user:${payload.sub}`);
      await this.prisma.tenantMember.updateMany({
        where: { tenantId, userId: payload.sub },
        data: { availability: 'ONLINE', lastActiveAt: new Date() },
      });
      this.server.to(`tenant:${tenantId}`).emit(SOCKET_EVENTS.PRESENCE_UPDATED, {
        userId: payload.sub,
        availability: 'ONLINE',
      });
    } catch (error) {
      this.disconnectWithError(
        client,
        'UNAUTHENTICATED',
        error instanceof Error ? error.message : 'Authentication failed',
      );
    }
  }

  async handleDisconnect(client: AuthedSocket): Promise<void> {
    const identity = client.data.identity;
    if (!identity) return;
    const remaining = await this.server
      .in(`user:${identity.userId}`)
      .fetchSockets()
      .then((sockets) => sockets.length);
    if (remaining === 0) {
      await this.prisma.tenantMember
        .updateMany({
          where: { tenantId: identity.tenantId, userId: identity.userId },
          data: { availability: 'OFFLINE', lastActiveAt: new Date() },
        })
        .catch(() => undefined);
      this.server.to(`tenant:${identity.tenantId}`).emit(SOCKET_EVENTS.PRESENCE_UPDATED, {
        userId: identity.userId,
        availability: 'OFFLINE',
      });
    }
  }

  @SubscribeMessage('conversation:join')
  async joinConversation(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() body: { conversationId?: string },
  ): Promise<{ joined: boolean }> {
    const identity = client.data.identity;
    if (!identity || !body?.conversationId) return { joined: false };
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: body.conversationId, tenantId: identity.tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!conversation) return { joined: false };
    await client.join(`conversation:${conversation.id}`);
    return { joined: true };
  }

  @SubscribeMessage('conversation:leave')
  async leaveConversation(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() body: { conversationId?: string },
  ): Promise<{ left: boolean }> {
    if (body?.conversationId) await client.leave(`conversation:${body.conversationId}`);
    return { left: true };
  }

  @SubscribeMessage(SOCKET_EVENTS.TYPING_START)
  async typingStart(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() body: { conversationId?: string },
  ): Promise<void> {
    const identity = client.data.identity;
    if (!identity || !body?.conversationId) return;
    await this.broadcastTyping(client, identity, body.conversationId, SOCKET_EVENTS.TYPING_START);
  }

  @SubscribeMessage(SOCKET_EVENTS.TYPING_STOP)
  async typingStop(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() body: { conversationId?: string },
  ): Promise<void> {
    const identity = client.data.identity;
    if (!identity || !body?.conversationId) return;
    await this.broadcastTyping(client, identity, body.conversationId, SOCKET_EVENTS.TYPING_STOP);
  }

  @SubscribeMessage('presence:set')
  async setPresence(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() body: { availability?: 'ONLINE' | 'AWAY' | 'OFFLINE' },
  ): Promise<void> {
    const identity = client.data.identity;
    const allowed = ['ONLINE', 'AWAY', 'OFFLINE'] as const;
    if (!identity || !body?.availability || !allowed.includes(body.availability)) return;
    await this.prisma.tenantMember.updateMany({
      where: { tenantId: identity.tenantId, userId: identity.userId },
      data: { availability: body.availability, lastActiveAt: new Date() },
    });
    this.server.to(`tenant:${identity.tenantId}`).emit(SOCKET_EVENTS.PRESENCE_UPDATED, {
      userId: identity.userId,
      availability: body.availability,
    });
  }

  emitToTenant(tenantId: string, event: string, payload: unknown): void {
    this.server?.to(`tenant:${tenantId}`).emit(event, payload);
  }

  emitToUser(tenantId: string, userId: string, event: string, payload: unknown): void {
    this.server?.to(`tenant:${tenantId}:user:${userId}`).emit(event, payload);
  }

  emitToConversation(
    tenantId: string,
    conversationId: string,
    event: string,
    payload: unknown,
  ): void {
    this.server?.to(`tenant:${tenantId}`).to(`conversation:${conversationId}`).emit(event, payload);
  }

  private async broadcastTyping(
    client: AuthedSocket,
    identity: SocketIdentity,
    conversationId: string,
    event: string,
  ): Promise<void> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId: identity.tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!conversation) return;
    const user = await this.prisma.user.findUnique({
      where: { id: identity.userId },
      select: { name: true },
    });
    const payload: TypingPayload = {
      conversationId,
      userId: identity.userId,
      name: user?.name ?? 'Someone',
    };
    client
      .to(`conversation:${conversationId}`)
      .to(`tenant:${identity.tenantId}`)
      .emit(event, payload);
  }

  private disconnectWithError(client: Socket, code: string, message: string): void {
    const payload: SocketErrorPayload = { code, message };
    client.emit('socket:error', payload);
    client.disconnect(true);
  }
}
