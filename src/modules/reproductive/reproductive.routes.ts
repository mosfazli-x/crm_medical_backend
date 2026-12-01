import type { FastifyInstance } from 'fastify'
import { ReproductiveController } from './reproductive.controller'
import { ReproductiveService } from './reproductive.service'
import { requirePermission } from '../../shared/middleware'

export async function reproductiveRoutes(fastify: FastifyInstance) {
  const service = new ReproductiveService(fastify.db)
  const controller = new ReproductiveController(service)

  fastify.get<{ Params: { patientId: string } }>(
    '/:patientId',
    { preHandler: requirePermission('patients.clinical') },
    controller.getBundle.bind(controller)
  )

  fastify.put<{ Params: { patientId: string } }>(
    '/:patientId/menstrual-history',
    { preHandler: requirePermission('patients.clinical') },
    controller.updateMenstrualHistory.bind(controller)
  )

  fastify.put<{ Params: { patientId: string } }>(
    '/:patientId/sexual-history',
    { preHandler: requirePermission('patients.clinical') },
    controller.updateSexualHistory.bind(controller)
  )

  fastify.put<{ Params: { patientId: string } }>(
    '/:patientId/surgeries',
    { preHandler: requirePermission('patients.clinical') },
    controller.syncSurgeries.bind(controller)
  )

  fastify.put<{ Params: { patientId: string } }>(
    '/:patientId/contraceptives',
    { preHandler: requirePermission('patients.clinical') },
    controller.syncContraceptives.bind(controller)
  )

  fastify.put<{ Params: { patientId: string } }>(
    '/:patientId/family-history',
    { preHandler: requirePermission('patients.clinical') },
    controller.syncFamilyHistory.bind(controller)
  )

  fastify.put<{ Params: { patientId: string } }>(
    '/:patientId/reproductive-summary',
    { preHandler: requirePermission('patients.clinical') },
    controller.updateReproductiveSummary.bind(controller)
  )
}