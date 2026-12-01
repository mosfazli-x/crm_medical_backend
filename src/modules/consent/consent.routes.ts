import type { FastifyInstance } from 'fastify'
import { ConsentController } from './consent.controller'
import { ConsentService } from './consent.service'
import { requirePermission, requireRole } from '../../shared/middleware'

export async function consentRoutes(fastify: FastifyInstance) {
  const service = new ConsentService(fastify.db)
  const controller = new ConsentController(service)

  fastify.get<{ Params: { patientId: string } }>('/patient/:patientId', { preHandler: requirePermission('patients.clinical') }, controller.getByPatient.bind(controller))
  fastify.get<{ Params: { patientId: string } }>('/patient/:patientId/active', { preHandler: requirePermission('patients.clinical') }, controller.getActive.bind(controller))
  fastify.post('/', { preHandler: requirePermission('patients.clinical') }, controller.grant.bind(controller))
  fastify.patch<{ Params: { id: string } }>('/:id/revoke', { preHandler: requirePermission('patients.clinical') }, controller.revoke.bind(controller))
  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: requireRole('admin_doctor') }, controller.delete.bind(controller))
}