import type { FastifyInstance } from 'fastify'
import { ScreeningController } from './screening.controller'
import { ScreeningService } from './screening.service'
import { requirePermission } from '../../shared/middleware'

export async function screeningRoutes(fastify: FastifyInstance) {
  const service = new ScreeningService(fastify.db)
  const controller = new ScreeningController(service)

  fastify.get<{ Querystring: { patientId?: string } }>('/schedules', { preHandler: requirePermission('patients.clinical') }, controller.getSchedules.bind(controller))
  fastify.get('/schedules/overdue', { preHandler: requirePermission('patients.clinical') }, controller.getOverdueSchedules.bind(controller))
  fastify.get<{ Querystring: { days?: string } }>('/schedules/upcoming', { preHandler: requirePermission('patients.clinical') }, controller.getDueSchedules.bind(controller))
  fastify.get<{ Params: { id: string } }>('/schedules/:id', { preHandler: requirePermission('patients.clinical') }, controller.getScheduleById.bind(controller))
  fastify.post('/schedules', { preHandler: requirePermission('patients.clinical') }, controller.createSchedule.bind(controller))
  fastify.put<{ Params: { id: string } }>('/schedules/:id', { preHandler: requirePermission('patients.clinical') }, controller.updateSchedule.bind(controller))
  fastify.delete<{ Params: { id: string } }>('/schedules/:id', { preHandler: requirePermission('patients.clinical') }, controller.deleteSchedule.bind(controller))

  fastify.get<{ Querystring: { patientId?: string; screeningType?: string } }>('/results', { preHandler: requirePermission('patients.clinical') }, controller.getResults.bind(controller))
  fastify.get<{ Params: { id: string } }>('/results/:id', { preHandler: requirePermission('patients.clinical') }, controller.getResultById.bind(controller))
  fastify.post('/results', { preHandler: requirePermission('patients.clinical') }, controller.createResult.bind(controller))

  fastify.get('/patients/search', { preHandler: requirePermission('patients.view') }, controller.searchPatients.bind(controller))
}