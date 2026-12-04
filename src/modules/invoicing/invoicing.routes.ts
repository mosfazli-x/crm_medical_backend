import type { FastifyInstance } from 'fastify'
import { InvoicingController } from './invoicing.controller'
import { InvoicingService } from './invoicing.service'
import { requirePermission } from '../../shared/middleware'

export async function invoicingRoutes(fastify: FastifyInstance) {
  const service = new InvoicingService(fastify.db)
  const controller = new InvoicingController(service)

  const view = { preHandler: requirePermission('invoicing.view') }
  const manage = { preHandler: requirePermission('invoicing.manage') }

  // Invoices
  fastify.get('/', view, controller.list.bind(controller))
  fastify.get('/summary', view, controller.getSummary.bind(controller))
  fastify.get('/:id', view, controller.get.bind(controller))
  fastify.get('/:id/print', view, controller.print.bind(controller))
  fastify.post('/', manage, controller.create.bind(controller))
  fastify.post('/from-billing', manage, controller.createFromBilling.bind(controller))
  fastify.put('/:id', manage, controller.update.bind(controller))
  fastify.post('/:id/issue', manage, controller.issue.bind(controller))
  fastify.post('/:id/void', manage, controller.void.bind(controller))

  // Payments
  fastify.get('/payments/list', view, controller.listPayments.bind(controller))
  fastify.post('/:id/payments', manage, controller.addPayment.bind(controller))

  // Credit notes
  fastify.get('/credit-notes/list', view, controller.listCreditNotes.bind(controller))
  fastify.post('/:id/credit-notes', manage, controller.createCreditNote.bind(controller))
  fastify.post('/credit-notes/:id/apply', manage, controller.applyCreditNote.bind(controller))
  fastify.post('/credit-notes/:id/void', manage, controller.voidCreditNote.bind(controller))

  // Refunds
  fastify.get('/refunds/list', view, controller.listRefunds.bind(controller))
  fastify.post('/refunds', manage, controller.createRefund.bind(controller))

  // Patient balance
  fastify.get('/patients/:patientId/balance', view, controller.getPatientBalance.bind(controller))
}
