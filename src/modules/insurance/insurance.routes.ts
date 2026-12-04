import type { FastifyInstance } from 'fastify'
import { InsuranceController } from './insurance.controller'
import { InsuranceService } from './insurance.service'
import { requirePermission } from '../../shared/middleware'

export async function insuranceRoutes(fastify: FastifyInstance) {
  const service = new InsuranceService(fastify.db)
  const controller = new InsuranceController(service)

  const view = { preHandler: requirePermission('insurance.view') }
  const manage = { preHandler: requirePermission('insurance.manage') }

  // Providers
  fastify.get('/providers', view, controller.listProviders.bind(controller))
  fastify.post('/providers', manage, controller.createProvider.bind(controller))
  fastify.put('/providers/:id', manage, controller.updateProvider.bind(controller))
  fastify.delete('/providers/:id', manage, controller.deleteProvider.bind(controller))

  // Plans & tariffs
  fastify.get('/plans', view, controller.listPlans.bind(controller))
  fastify.post('/plans', manage, controller.createPlan.bind(controller))
  fastify.put('/plans/:id', manage, controller.updatePlan.bind(controller))
  fastify.delete('/plans/:id', manage, controller.deletePlan.bind(controller))
  fastify.get('/copayment/preview', view, controller.previewSplit.bind(controller))

  // Patient policies
  fastify.get('/patients/:patientId/policies', view, controller.listPolicies.bind(controller))
  fastify.post('/policies', manage, controller.createPolicy.bind(controller))
  fastify.put('/policies/:id', manage, controller.updatePolicy.bind(controller))
  fastify.delete('/policies/:id', manage, controller.deletePolicy.bind(controller))
  fastify.patch('/policies/:id/eligibility', manage, controller.setEligibility.bind(controller))

  // Claims
  fastify.get('/claims', view, controller.listClaims.bind(controller))
  fastify.get('/claims/:id', view, controller.getClaim.bind(controller))
  fastify.post('/claims', manage, controller.createClaim.bind(controller))
  fastify.post('/claims/:id/respond', manage, controller.respondClaim.bind(controller))
  fastify.post('/claims/:id/settle', manage, controller.settleClaim.bind(controller))

  // Settlements & reports
  fastify.get('/settlements', view, controller.listSettlements.bind(controller))
  fastify.get('/reports/receivables', view, controller.getReceivables.bind(controller))
  fastify.get('/reports/summary', view, controller.getSummary.bind(controller))
}
