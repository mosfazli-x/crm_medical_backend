import type { FastifyInstance } from 'fastify'
import { ProcurementController } from './procurement.controller'
import { ProcurementService } from './procurement.service'
import { requirePermission } from '../../shared/middleware'

export async function procurementRoutes(fastify: FastifyInstance) {
  const service = new ProcurementService(fastify.db)
  const controller = new ProcurementController(service)

  const view = { preHandler: requirePermission('procurement.view') }
  const manage = { preHandler: requirePermission('procurement.manage') }

  // Suppliers
  fastify.get('/suppliers', view, controller.listSuppliers.bind(controller))
  fastify.post('/suppliers', manage, controller.createSupplier.bind(controller))
  fastify.put('/suppliers/:id', manage, controller.updateSupplier.bind(controller))
  fastify.delete('/suppliers/:id', manage, controller.deleteSupplier.bind(controller))

  // Purchase orders
  fastify.get('/purchase-orders', view, controller.listPurchaseOrders.bind(controller))
  fastify.get('/purchase-orders/:id', view, controller.getPurchaseOrder.bind(controller))
  fastify.post('/purchase-orders', manage, controller.createPurchaseOrder.bind(controller))
  fastify.put('/purchase-orders/:id', manage, controller.updatePurchaseOrder.bind(controller))
  fastify.post('/purchase-orders/:id/approve', manage, controller.approvePurchaseOrder.bind(controller))
  fastify.post('/purchase-orders/:id/cancel', manage, controller.cancelPurchaseOrder.bind(controller))

  // Goods receipts / purchase invoices
  fastify.get('/goods-receipts', view, controller.listGoodsReceipts.bind(controller))
  fastify.get('/goods-receipts/:id', view, controller.getGoodsReceipt.bind(controller))
  fastify.post('/goods-receipts', manage, controller.createGoodsReceipt.bind(controller))

  // Batches, expiry & write-offs
  fastify.get('/batches', view, controller.listBatches.bind(controller))
  fastify.get('/batches/expired', view, controller.getExpiredBatches.bind(controller))
  fastify.post('/batches/sync-expiry', manage, controller.syncExpiry.bind(controller))
  fastify.get('/write-offs', view, controller.listWriteOffs.bind(controller))
  fastify.post('/write-offs', manage, controller.writeOff.bind(controller))

  // Summary
  fastify.get('/summary', view, controller.getSummary.bind(controller))
}
