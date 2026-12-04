import type { FastifyInstance } from 'fastify'
import { PrescriptionController } from './prescriptions.controller'
import { PrescriptionService } from './prescriptions.service'
import { PrescriptionSafetyService } from './prescription-safety.service'
import { requirePermission } from '../../shared/middleware'

export async function prescriptionRoutes(fastify: FastifyInstance) {
  const service = new PrescriptionService(fastify.db)
  const safety = new PrescriptionSafetyService(fastify.db)
  const controller = new PrescriptionController(service, safety)

  const clinical = { preHandler: requirePermission('patients.clinical') }

  // Safety screening
  fastify.post('/check', clinical, (req, rep) => controller.check(req, rep))
  fastify.get('/interactions', clinical, (req, rep) => controller.listInteractions(req, rep))
  fastify.post('/safety/reindex', { preHandler: requirePermission('patients.edit') }, (req, rep) => controller.reindexSafety(req, rep))

  fastify.post('/', clinical, (req, rep) => controller.create(req, rep))

  fastify.get<{ Params: { patientId: string } }>('/patient/:patientId', clinical, (req, rep) => controller.getByPatient(req, rep))

  fastify.get<{ Params: { patientId: string } }>('/patient/:patientId/active', clinical, (req, rep) => controller.getActiveByPatient(req, rep))

  fastify.get<{ Params: { id: string } }>('/:id', clinical, (req, rep) => controller.getById(req, rep))

  fastify.put<{ Params: { id: string } }>('/:id', clinical, (req, rep) => controller.update(req, rep))

  fastify.post<{ Params: { id: string }; Body: { reason?: string } }>('/:id/discontinue', clinical, (req, rep) => controller.discontinue(req, rep))

  fastify.delete<{ Params: { id: string } }>('/:id', clinical, (req, rep) => controller.delete(req, rep))
}
