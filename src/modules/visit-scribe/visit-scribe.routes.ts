import type { FastifyInstance } from 'fastify'
import { requireRole } from '../../shared/middleware'
import { VisitScribeController } from './visit-scribe.controller'
import { VisitScribeService } from './visit-scribe.service'

/**
 * Ambient AI scribe endpoints, mounted under `/api/visits` alongside the visit
 * routes. Only clinicians can record and approve visits.
 */
export async function visitScribeRoutes(fastify: FastifyInstance) {
  const service = new VisitScribeService(fastify.db)
  const controller = new VisitScribeController(service)
  const clinicianOnly = { preHandler: requireRole('admin_doctor', 'doctor') }

  fastify.post('/:visitId/scribe/sessions', clinicianOnly, (req, rep) =>
    controller.createSession(req, rep),
  )
  fastify.get('/:visitId/scribe/sessions', clinicianOnly, (req, rep) =>
    controller.listSessions(req, rep),
  )
  fastify.get('/:visitId/scribe/sessions/:sessionId', clinicianOnly, (req, rep) =>
    controller.getSession(req, rep),
  )
  fastify.post('/:visitId/scribe/sessions/:sessionId/audio', clinicianOnly, (req, rep) =>
    controller.uploadAudio(req, rep),
  )
  fastify.post(
    '/:visitId/scribe/sessions/:sessionId/transcription/retry',
    clinicianOnly,
    (req, rep) => controller.retryTranscription(req, rep),
  )
  fastify.patch('/:visitId/scribe/sessions/:sessionId/transcript', clinicianOnly, (req, rep) =>
    controller.updateTranscript(req, rep),
  )
  fastify.post('/:visitId/scribe/sessions/:sessionId/extract', clinicianOnly, (req, rep) =>
    controller.extractDraft(req, rep),
  )
  fastify.patch('/:visitId/scribe/sessions/:sessionId/draft', clinicianOnly, (req, rep) =>
    controller.saveDraft(req, rep),
  )
  fastify.post('/:visitId/scribe/sessions/:sessionId/approve', clinicianOnly, (req, rep) =>
    controller.approve(req, rep),
  )
  fastify.delete('/:visitId/scribe/sessions/:sessionId', clinicianOnly, (req, rep) =>
    controller.discard(req, rep),
  )
}
