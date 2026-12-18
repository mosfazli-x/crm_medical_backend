import type { FastifyInstance } from 'fastify'
import { LabResultsController } from './lab-results.controller'
import { LabResultsService } from './lab-results.service'
import { requirePermission } from '../../shared/middleware'

export async function labResultsRoutes(fastify: FastifyInstance) {
  const service = new LabResultsService(fastify.db)
  const controller = new LabResultsController(service)

  fastify.get<{ Params: { patientId: string }; Querystring: { category?: string; reportType?: string } }>('/patient/:patientId', { preHandler: requirePermission('patients.clinical') }, controller.getByPatient.bind(controller))
  fastify.get<{ Params: { patientId: string } }>('/patient/:patientId/categories', { preHandler: requirePermission('patients.clinical') }, controller.getCategories.bind(controller))
  fastify.get<{ Params: { patientId: string }; Querystring: { testName: string } }>('/patient/:patientId/trend', { preHandler: requirePermission('patients.clinical') }, controller.getTrend.bind(controller))
  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('patients.clinical') }, controller.getById.bind(controller))
  fastify.post('/', { preHandler: requirePermission('patients.clinical') }, controller.create.bind(controller))
  fastify.post<{ Params: { patientId: string }; Body: { ids?: string[] } }>('/patient/:patientId/review', { preHandler: requirePermission('patients.clinical') }, controller.reviewPatient.bind(controller))
  fastify.post<{ Params: { id: string } }>('/:id/acknowledge', { preHandler: requirePermission('patients.clinical') }, controller.acknowledge.bind(controller))
  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('patients.clinical') }, controller.update.bind(controller))
  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('patients.clinical') }, controller.delete.bind(controller))
}
