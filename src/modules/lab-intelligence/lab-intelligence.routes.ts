import type { FastifyInstance } from 'fastify'
import { requirePermission, requireRole } from '../../shared/middleware'
import { LabIntelligenceController } from './lab-intelligence.controller'
import { LabIntelligenceService } from './lab-intelligence.service'

export async function labIntelligenceRoutes(fastify: FastifyInstance) {
  const service = new LabIntelligenceService(fastify.db)
  const controller = new LabIntelligenceController(service)

  fastify.post(
    '/analyze',
    { preHandler: requirePermission('patients.clinical') },
    controller.analyze.bind(controller),
  )
  fastify.get<{ Params: { patientId: string } }>(
    '/patient/:patientId/latest',
    { preHandler: requirePermission('patients.clinical') },
    controller.getLatest.bind(controller),
  )
  fastify.get<{ Params: { id: string } }>(
    '/:id',
    { preHandler: requirePermission('patients.clinical') },
    controller.getById.bind(controller),
  )
  fastify.post<{ Params: { id: string } }>(
    '/:id/review',
    { preHandler: [requirePermission('patients.clinical'), requireRole('doctor', 'admin_doctor')] },
    controller.review.bind(controller),
  )
}
