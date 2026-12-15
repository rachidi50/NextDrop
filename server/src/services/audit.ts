import type { Request } from 'express';
import { AuditLog, Notification } from '../models/index.js';
import { emitToOwner } from '../realtime/socket.js';

export async function audit(req: Request | null, action: string, target?: { type: string; id: unknown }, details?: unknown) {
  const u = req?.user;
  await AuditLog.create({ actorId: u?._id, actorLabel: u?.email ?? 'system', actorRole: u?.role ?? 'system', action, targetType: target?.type, targetId: target ? String(target.id) : undefined, details });
}
export async function notify(djId: unknown, type: string, data: Record<string, unknown> = {}) {
  const n = await Notification.create({ djId, type, data } as any);
  emitToOwner(String(djId), 'notification', { id: n._id, type, data, createdAt: n.createdAt });
}
