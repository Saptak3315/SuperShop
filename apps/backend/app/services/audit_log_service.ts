import crypto from 'node:crypto'
import { DateTime } from 'luxon'
import { v4 as uuidv4 } from 'uuid'
import AuditLog from '#models/audit_log'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

const GENESIS_HASH = '0'.repeat(64)

export type AuditVerificationResult = {
  isValid: boolean
  brokenAtId?: string
}

const stableStringify = (value: unknown): string => {
  if (value === null || value === undefined) return '{}'
  if (typeof value === 'string') {
    try {
      return stableStringify(JSON.parse(value))
    } catch {
      return JSON.stringify(value)
    }
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`
  }

  if (typeof value === 'object') {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`
      )
      .join(',')}}`
  }

  return JSON.stringify(value)
}

export default class AuditLogService {
  private canonicalizePayload(
    payload: Record<string, unknown> | string | null | undefined
  ): string {
    return stableStringify(payload ?? {})
  }

  public async logEvent(
    trx: TransactionClientContract,
    userId: string,
    action: string,
    actorId: string | null,
    payload: Record<string, unknown>
  ) {
    if (!userId) {
      throw new Error('userId is required to append an audit log entry')
    }

    const latestLog = await AuditLog.query({ client: trx })
      .where('user_id', userId)
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .first()

    const previousHash = latestLog?.currentHash ?? GENESIS_HASH
    const nextSequence = (latestLog?.sequence ?? 0) + 1
    const canonicalString = `${previousHash}${userId}${action}${this.canonicalizePayload(payload)}`
    const currentHash = crypto.createHash('sha256').update(canonicalString).digest('hex')

    const auditLog = await AuditLog.create(
      {
        id: uuidv4(),
        userId,
        action,
        actorId,
        payload,
        previousHash,
        currentHash,
        sequence: nextSequence,
      },
      { client: trx }
    )

    return auditLog
  }

  public async verifyChain(userId: string): Promise<AuditVerificationResult> {
    const logs = await AuditLog.query()
      .where('user_id', userId)
      .orderBy('sequence', 'asc')
      .orderBy('id', 'asc')

    let expectedPreviousHash = GENESIS_HASH

    for (const log of logs) {
      const canonicalString = `${expectedPreviousHash}${log.userId}${log.action}${this.canonicalizePayload(log.payload ?? {})}`
      const expectedCurrentHash = crypto.createHash('sha256').update(canonicalString).digest('hex')

      if (log.previousHash !== expectedPreviousHash || log.currentHash !== expectedCurrentHash) {
        return {
          isValid: false,
          brokenAtId: log.id,
        }
      }

      expectedPreviousHash = log.currentHash
    }

    return { isValid: true }
  }
}
