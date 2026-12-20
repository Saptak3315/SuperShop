import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'audit_logs'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.integer('sequence').unsigned().notNullable().defaultTo(0)
      table.index(['user_id', 'sequence'], 'audit_logs_user_id_sequence_index')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropIndex(['user_id', 'sequence'], 'audit_logs_user_id_sequence_index')
      table.dropColumn('sequence')
    })
  }
}
