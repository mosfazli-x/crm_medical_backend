import type { FastifyInstance } from 'fastify'
import { requirePermission } from '../../shared/middleware'
import { IcdCodingController } from './icd-coding.controller'
import { IcdCodingService } from './icd-coding.service'

export async function icdCodingRoutes(fastify: FastifyInstance) {
  const service = new IcdCodingService(fastify.db)
  const controller = new IcdCodingController(service)

  fastify.post(
    '/icd/suggest',
    { preHandler: requirePermission('patients.clinical') },
    controller.suggest.bind(controller),
  )
}
