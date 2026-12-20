import type { FastifyReply, FastifyRequest } from 'fastify'
import { env } from '../../config/env'
import { AppError } from '../../shared/errors'
import { VisitScribeService } from './visit-scribe.service'
import {
  ApproveScribeSessionSchema,
  CreateScribeSessionSchema,
  ExtractScribeDraftSchema,
  SaveScribeDraftSchema,
  ScribeAudioFieldsSchema,
  ScribeSessionParamsSchema,
  ScribeVisitParamsSchema,
  UpdateScribeTranscriptSchema,
} from './visit-scribe.schema'

function userIdOf(request: FastifyRequest): string | undefined {
  return (request.user as { id?: string } | undefined)?.id
}

function multipartErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' ? code : null
}

export class VisitScribeController {
  constructor(private service: VisitScribeService) {}

  async createSession(request: FastifyRequest, reply: FastifyReply) {
    const { visitId } = ScribeVisitParamsSchema.parse(request.params)
    const dto = CreateScribeSessionSchema.parse(request.body ?? {})
    const session = await this.service.createSession(visitId, dto, userIdOf(request))
    return reply.status(201).send({ success: true, data: session })
  }

  async listSessions(request: FastifyRequest, reply: FastifyReply) {
    const { visitId } = ScribeVisitParamsSchema.parse(request.params)
    const sessions = await this.service.listSessions(visitId)
    return reply.status(200).send({ success: true, data: sessions })
  }

  async getSession(request: FastifyRequest, reply: FastifyReply) {
    const { visitId, sessionId } = ScribeSessionParamsSchema.parse(request.params)
    const session = await this.service.getSession(visitId, sessionId)
    return reply.status(200).send({ success: true, data: session })
  }

  async uploadAudio(request: FastifyRequest, reply: FastifyReply) {
    const { visitId, sessionId } = ScribeSessionParamsSchema.parse(request.params)
    if (!request.isMultipart()) {
      throw new AppError('Request must be multipart/form-data', 400)
    }

    const maxBytes = env.VISIT_SCRIBE_MAX_AUDIO_MB * 1024 * 1024
    const fields: Record<string, string> = {}
    let audio: { buffer: Buffer } | null = null

    try {
      const parts = request.parts({
        limits: { fileSize: maxBytes, files: 1, fields: 4, parts: 5 },
      })
      for await (const part of parts) {
        if (part.type === 'file') {
          if (part.fieldname !== 'audio' || audio) {
            // Drain unexpected/extra files so the parser never stalls.
            part.file.resume()
            continue
          }
          const buffer = await part.toBuffer()
          audio = { buffer }
        } else if (typeof part.value === 'string') {
          fields[part.fieldname] = part.value
        }
      }
    } catch (error) {
      const code = multipartErrorCode(error)
      if (code === 'FST_REQ_FILE_TOO_LARGE') {
        throw new AppError(
          `Audio recording exceeds the ${env.VISIT_SCRIBE_MAX_AUDIO_MB} MB limit`,
          413,
        )
      }
      if (
        code === 'FST_FILES_LIMIT' ||
        code === 'FST_PARTS_LIMIT' ||
        code === 'FST_FIELDS_LIMIT'
      ) {
        throw new AppError('Invalid audio upload', 400)
      }
      throw error
    }

    const uploaded = audio as { buffer: Buffer } | null
    if (!uploaded || uploaded.buffer.length === 0) {
      throw new AppError('No audio file was uploaded', 400)
    }
    const { durationMs } = ScribeAudioFieldsSchema.parse(fields)

    const session = await this.service.uploadAudio(
      visitId,
      sessionId,
      { buffer: uploaded.buffer, durationMs },
      userIdOf(request),
    )
    return reply.status(202).send({
      success: true,
      message: 'Audio uploaded; transcription started',
      data: session,
    })
  }

  async retryTranscription(request: FastifyRequest, reply: FastifyReply) {
    const { visitId, sessionId } = ScribeSessionParamsSchema.parse(request.params)
    const session = await this.service.retryTranscription(visitId, sessionId)
    return reply.status(202).send({
      success: true,
      message: 'Transcription restarted',
      data: session,
    })
  }

  async updateTranscript(request: FastifyRequest, reply: FastifyReply) {
    const { visitId, sessionId } = ScribeSessionParamsSchema.parse(request.params)
    const dto = UpdateScribeTranscriptSchema.parse(request.body ?? {})
    const session = await this.service.updateTranscript(visitId, sessionId, dto)
    return reply.status(200).send({ success: true, data: session })
  }

  async extractDraft(request: FastifyRequest, reply: FastifyReply) {
    const { visitId, sessionId } = ScribeSessionParamsSchema.parse(request.params)
    const dto = ExtractScribeDraftSchema.parse(request.body ?? undefined)
    const session = await this.service.extractDraft(visitId, sessionId, dto, userIdOf(request))
    return reply.status(202).send({
      success: true,
      message: 'Draft extraction started',
      data: session,
    })
  }

  async saveDraft(request: FastifyRequest, reply: FastifyReply) {
    const { visitId, sessionId } = ScribeSessionParamsSchema.parse(request.params)
    const dto = SaveScribeDraftSchema.parse(request.body ?? {})
    const session = await this.service.saveDraft(visitId, sessionId, dto)
    return reply.status(200).send({ success: true, data: session })
  }

  async approve(request: FastifyRequest, reply: FastifyReply) {
    const { visitId, sessionId } = ScribeSessionParamsSchema.parse(request.params)
    const dto = ApproveScribeSessionSchema.parse(request.body ?? {})
    const result = await this.service.approve(visitId, sessionId, dto, userIdOf(request))
    return reply.status(200).send({
      success: true,
      message: result.alreadyApproved
        ? 'This session was already approved'
        : 'Visit note approved and saved',
      data: result.session,
      alreadyApproved: result.alreadyApproved,
    })
  }

  async discard(request: FastifyRequest, reply: FastifyReply) {
    const { visitId, sessionId } = ScribeSessionParamsSchema.parse(request.params)
    const session = await this.service.discard(visitId, sessionId)
    return reply.status(200).send({
      success: true,
      message: 'Scribe session discarded',
      data: session,
    })
  }
}
