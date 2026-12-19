import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { v4 as uuidv4 } from 'uuid'
import User from '#models/user'
import AuditLog from '#models/audit_log'
import AuditLogService from '#services/audit_log_service'

const buildUser = () => ({
  id: uuidv4(),
  storeName: `Audit Tenant ${Date.now()}`,
  email: `audit-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`,
  password: 'Password123!',
  role: 'OWNER' as const,
})

const createAuditEvents = async (
  service: AuditLogService,
  userId: string,
  events: Array<{ action: string; actorId: string | null; payload: Record<string, unknown> }>
) => {
  for (const event of events) {
    const trx = await db.transaction()
    await service.logEvent(trx, userId, event.action, event.actorId, event.payload)
    await trx.commit()
  }
}

test.group('AuditLogService | tamper-evident chain', () => {
  const cleanupUser = async (userId: string) => {
    await db.from('audit_logs').where('user_id', userId).delete()
    await db.from('sale_items').delete()
    await db.from('sales').where('user_id', userId).delete()
    await db.from('batches').where('user_id', userId).delete()
    await db.from('products').where('user_id', userId).delete()
    await User.query().where('id', userId).delete()
  }

  test('verifyChain returns true for a valid tenant log chain', async ({ assert }) => {
    const user = await User.create(buildUser())
    const service = new AuditLogService()

    try {
      await createAuditEvents(service, user.id, [
        {
          action: 'PRICE_OVERRIDE',
          actorId: user.id,
          payload: { productId: 'prod-1', oldPrice: 120, newPrice: 140 },
        },
        {
          action: 'STOCK_ADJUSTMENT',
          actorId: user.id,
          payload: { batchId: 'batch-1', delta: -5, reason: 'cycle_count' },
        },
        {
          action: 'UNAUTHORIZED_ACCESS',
          actorId: user.id,
          payload: { endpoint: '/inventory', sourceIp: '10.0.0.7', blocked: true },
        },
      ])

      const result = await service.verifyChain(user.id)

      assert.isTrue(result.isValid)
      assert.isUndefined(result.brokenAtId)
    } finally {
      await cleanupUser(user.id)
    }
  })

  test('verifyChain returns false when the audit log is tampered with', async ({ assert }) => {
    const user = await User.create(buildUser())
    const service = new AuditLogService()

    try {
      await createAuditEvents(service, user.id, [
        {
          action: 'BATCH_DELETED',
          actorId: user.id,
          payload: { batchId: 'batch-2', deletedBy: user.id },
        },
        {
          action: 'PRICE_OVERRIDE',
          actorId: user.id,
          payload: { productId: 'prod-2', oldPrice: 90, newPrice: 100 },
        },
      ])

      const firstLog = await AuditLog.query()
        .where('user_id', user.id)
        .orderBy('created_at', 'asc')
        .orderBy('id', 'asc')
        .firstOrFail()
      const originalPayload =
        typeof firstLog.payload === 'string' ? JSON.parse(firstLog.payload) : firstLog.payload

      await db
        .from('audit_logs')
        .where('id', firstLog.id)
        .update({
          payload: JSON.stringify({
            ...originalPayload,
            tampered: true,
          }),
        })

      const result = await service.verifyChain(user.id)

      assert.isFalse(result.isValid)
      assert.exists(result.brokenAtId)
    } finally {
      await cleanupUser(user.id)
    }
  })
})
