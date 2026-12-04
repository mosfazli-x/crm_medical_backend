import type { FastifyInstance } from 'fastify'
import { DailyReportsController } from './daily-reports.controller'
import { DailyReportsService } from './daily-reports.service'
import { requirePermission, requireRole } from '../../shared/middleware'

export async function dailyReportsRoutes(fastify: FastifyInstance) {
  const service = new DailyReportsService(fastify.db)
  const controller = new DailyReportsController(service)

  fastify.get('/sheet', { preHandler: requirePermission('dailyReports.view') }, (req, rep) => controller.listSheet(req, rep))

  fastify.put('/sheet/:id', { preHandler: requirePermission('dailyReports.manage') }, (req, rep) => controller.putSheetRow(req, rep))

  fastify.delete('/sheet/:id', { preHandler: requireRole('admin_doctor', 'doctor') }, (req, rep) => controller.deleteSheetRow(req, rep))

  fastify.get<{ Querystring: { reportDate?: string; from?: string; to?: string; paymentMethod?: string; procedure?: string; visitType?: string; patientId?: string } }>(
    '/',
    { preHandler: requirePermission('dailyReports.view') },
    (req, rep) => controller.list(req, rep)
  )

  fastify.post('/', { preHandler: requirePermission('dailyReports.manage') }, (req, rep) => controller.create(req, rep))

  fastify.get<{ Querystring: { from?: string; to?: string; paymentMethod?: string; procedure?: string; visitType?: string; patientId?: string } }>(
    '/stats',
    { preHandler: requirePermission('dailyReports.view') },
    (req, rep) => controller.stats(req, rep)
  )

  fastify.get<{ Querystring: { includeInactive?: string } }>(
    '/visit-types',
    { preHandler: requirePermission('dailyReports.view') },
    (req, rep) => controller.listVisitTypes(req, rep)
  )

  fastify.post('/visit-types', { preHandler: requireRole('admin_doctor', 'doctor') }, (req, rep) => controller.createVisitType(req, rep))

  fastify.put<{ Params: { id: string } }>('/visit-types/:id', { preHandler: requireRole('admin_doctor', 'doctor') }, (req, rep) => controller.updateVisitType(req, rep))

  fastify.delete<{ Params: { id: string } }>('/visit-types/:id', { preHandler: requireRole('admin_doctor', 'doctor') }, (req, rep) => controller.deleteVisitType(req, rep))

  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: requireRole('admin_doctor', 'doctor') }, (req, rep) => controller.delete(req, rep))
}
