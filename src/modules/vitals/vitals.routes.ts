import type { FastifyInstance } from 'fastify'
import { VitalsController } from './vitals.controller'
import { VitalsService } from './vitals.service'
import { requirePermission } from '../../shared/middleware'

export async function vitalsRoutes(fastify: FastifyInstance) {
  const service = new VitalsService(fastify.db)
  const controller = new VitalsController(service)

  const clinical = { preHandler: requirePermission('patients.clinical') }

  fastify.post('/', clinical, controller.create.bind(controller))
  fastify.get('/patient/:patientId', clinical, controller.listByPatient.bind(controller))
  fastify.get('/patient/:patientId/latest', clinical, controller.getLatest.bind(controller))
  fastify.get('/patient/:patientId/trend', clinical, controller.getTrend.bind(controller))
  fastify.get('/:id', clinical, controller.getById.bind(controller))
  fastify.put('/:id', clinical, controller.update.bind(controller))
  fastify.delete('/:id', clinical, controller.delete.bind(controller))
}
