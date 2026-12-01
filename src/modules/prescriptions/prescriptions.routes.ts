import type { FastifyInstance } from 'fastify'
import { PrescriptionController } from './prescriptions.controller'
import { PrescriptionService } from './prescriptions.service'
import { requirePermission } from '../../shared/middleware'

export async function prescriptionRoutes(fastify: FastifyInstance) {
  const service = new PrescriptionService(fastify.db)
  const controller = new PrescriptionController(service)

  fastify.post('/', { preHandler: requirePermission('patients.clinical') }, (req, rep) => controller.create(req, rep))

  fastify.get<{ Params: { patientId: string } }>('/patient/:patientId', { preHandler: requirePermission('patients.clinical') }, (req, rep) => controller.getByPatient(req, rep))

  fastify.get<{ Params: { patientId: string } }>('/patient/:patientId/active', { preHandler: requirePermission('patients.clinical') }, (req, rep) => controller.getActiveByPatient(req, rep))

  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('patients.clinical') }, (req, rep) => controller.getById(req, rep))

  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('patients.clinical') }, (req, rep) => controller.update(req, rep))

  fastify.post<{ Params: { id: string }; Body: { reason?: string } }>('/:id/discontinue', { preHandler: requirePermission('patients.clinical') }, (req, rep) => controller.discontinue(req, rep))

  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('patients.clinical') }, (req, rep) => controller.delete(req, rep))
}
