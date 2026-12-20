import type { FastifyInstance } from 'fastify'
import { PatientController } from './patients.controller'
import { PatientService } from './patients.service'
import { PatientProfileController } from './patient-profile.controller'
import { PatientProfileService } from './patient-profile.service'
import { PatientTimelineService } from './patient-timeline.service'
import { buildFullRecordHtml } from './patient-record.template'
import { authenticate, requirePermission, requireRole } from '../../shared/middleware'
import {
  ClinicalSummaryController,
  ClinicalSummaryService,
  DbClinicalSummaryStore,
  PatientClinicalSummaryLoader,
  clinicalSummaryAiService,
} from '../clinical-summary'

export async function patientRoutes(fastify: FastifyInstance) {
  const service = new PatientService(fastify.db)
  const controller = new PatientController(service)
  const profileService = new PatientProfileService(fastify.db)
  const profileController = new PatientProfileController(profileService)
  const timelineService = new PatientTimelineService(fastify.db)
  const clinicalSummaryService = new ClinicalSummaryService(
    new PatientClinicalSummaryLoader(fastify.db),
    clinicalSummaryAiService,
    new DbClinicalSummaryStore(fastify.db),
  )
  const clinicalSummaryController = new ClinicalSummaryController(clinicalSummaryService)

  fastify.post('/register', { preHandler: requirePermission('patients.create') }, (req, rep) => controller.create(req, rep))

  fastify.get('/', { preHandler: requirePermission('patients.view') }, (req, rep) => controller.findAll(req, rep))

  fastify.get('/search', { preHandler: requirePermission('patients.view') }, (req, rep) => controller.search(req, rep))

  fastify.get<{ Params: { id: string } }>('/:id/basic', { preHandler: requirePermission('patients.view') }, (req, rep) => controller.findBasic(req, rep))

  fastify.get<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('patients.clinical') }, (req, rep) => controller.findById(req, rep))

  fastify.put<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('patients.edit') }, (req, rep) => controller.update(req, rep))

  fastify.post('/send-sms', { preHandler: requireRole('admin_doctor', 'doctor') }, (req, rep) => controller.sendSms(req, rep))

  fastify.delete<{ Params: { id: string } }>('/:id', { preHandler: requirePermission('patients.delete') }, (req, rep) => controller.delete(req, rep))

  fastify.delete<{ Params: { patientId: string; attachmentId: string } }>(
    '/:patientId/attachments/:attachmentId',
    { preHandler: requirePermission('patients.attachments') },
    (req, rep) => controller.deleteAttachment(req, rep)
  )

  fastify.get<{ Params: { patientId: string } }>(
    '/:patientId/attachments',
    { preHandler: requirePermission('patients.attachments') },
    (req, rep) => controller.listAttachments(req, rep)
  )

  fastify.post<{ Params: { patientId: string } }>(
    '/:patientId/attachments',
    { preHandler: requirePermission('patients.attachments') },
    (req, rep) => controller.uploadAttachment(req, rep)
  )

  fastify.get<{ Params: { patientId: string; attachmentId: string }; Querystring: { download?: string } }>(
    '/:patientId/attachments/:attachmentId/download',
    { preHandler: requirePermission('patients.attachments') },
    (req, rep) => controller.getDownloadUrl(req, rep)
  )

  fastify.patch(
    '/me',
    { preHandler: authenticate },
    (req, rep) => controller.updateMyProfile(req, rep)
  )

  fastify.get(
    '/doctors',
    { preHandler: authenticate },
    (req, rep) => controller.getDoctors(req, rep)
  )

  fastify.get<{ Params: { id: string } }>(
    '/:id/profile',
    { preHandler: requirePermission('patients.clinical') },
    (req, rep) => profileController.getProfile(req, rep)
  )

  fastify.get<{ Params: { id: string }; Querystring: { refresh?: string } }>(
    '/:id/clinical-summary',
    { preHandler: requirePermission('patients.clinical') },
    (req, rep) => clinicalSummaryController.get(req, rep)
  )

  fastify.get<{ Params: { id: string }; Querystring: { from?: string; to?: string; types?: string } }>(
    '/:id/timeline',
    { preHandler: requirePermission('patients.clinical') },
    async (req, rep) => {
      const { id } = req.params
      const types = req.query.types ? req.query.types.split(',') : undefined
      const data = await timelineService.getTimeline(id, {
        from: req.query.from,
        to: req.query.to,
        types,
      })
      return rep.status(200).send({ success: true, data })
    }
  )

  fastify.get<{ Params: { id: string } }>(
    '/:id/full-record',
    { preHandler: requirePermission('patients.clinical') },
    async (req, rep) => {
      const { id } = req.params
      const data = await profileService.getPatientProfile(id)
      const generatedAt = new Date().toLocaleDateString('fa-IR', {
        year: 'numeric', month: 'long', day: 'numeric',
        hour: '2-digit', minute: '2-digit',
      })
      const html = buildFullRecordHtml(data, generatedAt)
      rep.header('Content-Type', 'text/html; charset=utf-8')
      return rep.send(html)
    }
  )

  fastify.get<{ Params: { attachmentId: string } }>(
    '/files/:attachmentId',
    { preHandler: requirePermission('patients.attachments') },
    (req, rep) => controller.serveFile(req, rep)
  )
}
