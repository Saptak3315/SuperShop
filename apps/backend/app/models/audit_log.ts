import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import User from '#models/user'

export default class AuditLog extends BaseModel {
  public static table = 'audit_logs'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare userId: string

  @column()
  declare action: string

  @column()
  declare actorId: string | null

  @column()
  declare payload: Record<string, unknown>

  @column()
  declare previousHash: string

  @column()
  declare currentHash: string

  @column()
  declare sequence: number

  @column.dateTime({ autoCreate: true, precision: 3 })
  declare createdAt: DateTime

  @belongsTo(() => User)
  declare user: BelongsTo<typeof User>
}
