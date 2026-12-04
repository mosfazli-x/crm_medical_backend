import type { FastifyInstance } from 'fastify'
import { ReceptionController } from './reception.controller'
import { ReceptionService } from './reception.service'
import { requirePermission } from '../../shared/middleware'

export async function receptionRoutes(fastify: FastifyInstance) {
  const service = new ReceptionService(fastify.db)
  const controller = new ReceptionController(service)

  const view = { preHandler: requirePermission('reception.view') }
  const manage = { preHandler: requirePermission('reception.manage') }

  // Rooms
  fastify.get('/rooms', view, controller.listRooms.bind(controller))
  fastify.post('/rooms', manage, controller.createRoom.bind(controller))
  fastify.put('/rooms/:id', manage, controller.updateRoom.bind(controller))
  fastify.delete('/rooms/:id', manage, controller.deleteRoom.bind(controller))

  // Waiting-room dashboard
  fastify.get('/board', view, controller.getBoard.bind(controller))
  fastify.get('/stats', view, controller.getStats.bind(controller))
  fastify.get('/queue', view, controller.listQueue.bind(controller))
  fastify.get('/queue/:id', view, controller.getEntry.bind(controller))
  fastify.get('/patients/:patientId/history', view, controller.getPatientHistory.bind(controller))

  // Lifecycle
  fastify.post('/check-in', manage, controller.checkIn.bind(controller))
  fastify.post('/queue/:id/call', manage, controller.call.bind(controller))
  fastify.post('/queue/:id/start', manage, controller.start.bind(controller))
  fastify.post('/queue/:id/complete', manage, controller.complete.bind(controller))
  fastify.post('/queue/:id/checkout', manage, controller.checkout.bind(controller))
  fastify.post('/queue/:id/no-show', manage, controller.noShow.bind(controller))
  fastify.post('/queue/:id/cancel', manage, controller.cancel.bind(controller))

  // Adjustments
  fastify.patch('/queue/:id/priority', manage, controller.setPriority.bind(controller))
  fastify.patch('/queue/:id/room', manage, controller.assignRoom.bind(controller))
  fastify.patch('/queue/:id/notes', manage, controller.updateNotes.bind(controller))
}
