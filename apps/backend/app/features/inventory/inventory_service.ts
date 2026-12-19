import Product from '#models/product'
import Batch from '#models/batch'
import type User from '#models/user'
import { v4 as uuidv4 } from 'uuid'
import { DateTime } from 'luxon'
import AuditLogService from '#services/audit_log_service'
import db from '@adonisjs/lucid/services/db'

const auditLogService = new AuditLogService()

export default class InventoryService {
  /**
   * Create a new product
   */
  public async createProduct(user: User, data: any) {
    const product = await Product.create({
      id: uuidv4(),
      userId: user.id,
      barcode: data.barcode,
      name: data.name,
      category: data.category,
      unit: data.unit,
      minStockAlert: data.minStockAlert || 10,
    })
    return product
  }

  /**
   * Update an existing product
   */
  public async updateProduct(user: User, productId: string, data: any) {
    const product = await Product.query()
      .where('id', productId)
      .where('user_id', user.id)
      .whereNull('deleted_at')
      .firstOrFail()

    product.merge({
      barcode: data.barcode,
      name: data.name,
      category: data.category,
      unit: data.unit,
      minStockAlert: data.minStockAlert,
    })

    await product.save()
    return product
  }

  /**
   * Soft-delete a product
   */
  public async deleteProduct(user: User, productId: string) {
    const product = await Product.query()
      .where('id', productId)
      .where('user_id', user.id)
      .whereNull('deleted_at')
      .firstOrFail()

    product.deletedAt = DateTime.now()
    await product.save()

    await auditLogService.logEvent(await db.transaction(), user.id, 'BATCH_DELETED', user.id, {
      productId,
      deletedAt: product.deletedAt.toISO(),
    })

    return product
  }

  /**
   * List products for a user with total stock
   */
  public async listProducts(user: User, page: number = 1, limit: number = 20, search?: string) {
    const now = DateTime.now()
    const query = Product.query().where('user_id', user.id).whereNull('deleted_at')

    if (search) {
      query.where('name', 'LIKE', `%${search}%`)
    }

    const productsPagination = await query
      .preload('batches', (bQuery) => {
        bQuery
          .where('status', 'ACTIVE')
          .where('quantity', '>', 0)
          .where('expiry_date', '>', now.toSQLDate()!)
      })
      .paginate(page, limit)

    return {
      ...productsPagination.toJSON(),
      data: productsPagination.all().map((product) => {
        const totalStock = product.batches.reduce((sum, batch) => sum + batch.quantity, 0)
        return {
          ...product.toJSON(),
          totalStock,
        }
      }),
    }
  }

  /**
   * Create a new batch for a product
   */
  public async createBatch(user: User, data: any) {
    const trx = await db.transaction()

    try {
      const batch = await Batch.create(
        {
          id: uuidv4(),
          userId: user.id,
          productId: data.productId,
          batchNumber: data.batchNumber,
          quantity: data.quantity,
          receivedDate: DateTime.fromISO(data.receivedDate),
          expiryDate: DateTime.fromISO(data.expiryDate),
          costPrice: data.costPrice,
          sellingPrice: data.sellingPrice,
          status: 'ACTIVE',
        },
        { client: trx }
      )

      await auditLogService.logEvent(trx, user.id, 'STOCK_ADJUSTMENT', user.id, {
        batchId: batch.id,
        productId: data.productId,
        quantityAdded: data.quantity,
        receivedDate: data.receivedDate,
        action: 'BATCH_CREATED',
      })

      await trx.commit()
      return batch
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }

  /**
   * Create multiple batches in bulk
   */
  public async createBatchesBulk(user: User, data: { batches: any[] }) {
    const batches = []
    for (const batchData of data.batches) {
      const batch = await Batch.create({
        id: uuidv4(),
        userId: user.id,
        productId: batchData.productId,
        batchNumber: batchData.batchNumber,
        quantity: batchData.quantity,
        receivedDate: DateTime.fromISO(batchData.receivedDate),
        expiryDate: DateTime.fromISO(batchData.expiryDate),
        costPrice: batchData.costPrice,
        sellingPrice: batchData.sellingPrice,
        status: 'ACTIVE',
      })
      batches.push(batch)
    }
    return batches
  }

  /**
   * Get expiring batches
   */
  public async getExpiringBatches(user: User, days: number = 7) {
    const threshold = DateTime.now().plus({ days }).toISODate()
    const batches = await Batch.query()
      .where('user_id', user.id)
      .where('status', 'ACTIVE')
      .where('quantity', '>', 0)
      .where('expiry_date', '<=', threshold!)
      .preload('product')
      .orderBy('expiry_date', 'asc')

    return batches
  }
}
