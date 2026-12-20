import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'audit_logs'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.string('id', 36).primary()
      table
        .string('user_id', 36)
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE')
      table.string('action', 100).notNullable()
      table.string('actor_id', 36).nullable()
      table.json('payload').notNullable()
      table.string('previous_hash', 64).notNullable()
      table.string('current_hash', 64).notNullable()
      table.timestamp('created_at', { precision: 3 }).notNullable()

      table.index(['user_id', 'created_at'])
      table.index(['user_id', 'current_hash'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
