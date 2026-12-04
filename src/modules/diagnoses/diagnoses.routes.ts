import type { FastifyInstance } from 'fastify'
import { DiagnosesController } from './diagnoses.controller'
import { DiagnosesService } from './diagnoses.service'
import { requirePermission } from '../../shared/middleware'

export async function diagnosesRoutes(fastify: FastifyInstance) {
  const service = new DiagnosesService(fastify.db)
  const controller = new DiagnosesController(service)

  const clinical = { preHandler: requirePermission('patients.clinical') }

  // ICD-10 catalogue
  fastify.get('/icd', clinical, controller.searchIcd.bind(controller))
  fastify.get('/icd/categories', clinical, controller.listIcdCategories.bind(controller))
  fastify.post('/icd/reindex', { preHandler: requirePermission('patients.edit') }, controller.reindexIcd.bind(controller))

  // Diagnoses
  fastify.post('/', clinical, controller.createDiagnosis.bind(controller))
  fastify.get('/patient/:patientId', clinical, controller.listDiagnoses.bind(controller))
  fastify.get('/visit/:visitId', clinical, controller.listByVisit.bind(controller))
  fastify.put('/:id', clinical, controller.updateDiagnosis.bind(controller))
  fastify.delete('/:id', clinical, controller.deleteDiagnosis.bind(controller))

  // Treatment plans
  fastify.post('/plans', clinical, controller.createPlan.bind(controller))
  fastify.get('/plans/patient/:patientId', clinical, controller.listPlans.bind(controller))
  fastify.get('/plans/:id', clinical, controller.getPlan.bind(controller))
  fastify.put('/plans/:id', clinical, controller.updatePlan.bind(controller))
  fastify.delete('/plans/:id', clinical, controller.deletePlan.bind(controller))
}
