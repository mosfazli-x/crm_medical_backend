import type { FastifyInstance } from 'fastify'
import { ScheduleController } from './schedule.controller'
import { ScheduleService } from './schedule.service'
import { requirePermission, requireRole } from '../../shared/middleware'

export async function scheduleRoutes(fastify: FastifyInstance) {
  const service = new ScheduleService(fastify.db)
  const controller = new ScheduleController(service)

  fastify.get('/assignees', { preHandler: requirePermission('tasks.manage') }, (req, rep) => controller.listAssignees(req, rep))
  fastify.get('/', { preHandler: requirePermission('tasks.view') }, (req, rep) => controller.list(req, rep))
  fastify.post('/', { preHandler: requirePermission('tasks.manage') }, (req, rep) => controller.create(req, rep))

  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('tasks.view') }, (req, rep) => controller.getById(req, rep))
  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('tasks.manage') }, (req, rep) => controller.update(req, rep))
  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: requireRole('admin_doctor') }, (req, rep) => controller.delete(req, rep))
  fastify.post<{ Params: { id: string } }>('/:id/status', { preHandler: requirePermission('tasks.update') }, (req, rep) => controller.changeStatus(req, rep))
}
