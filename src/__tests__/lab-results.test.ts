import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll } from 'vitest'
import { api, generatePhone, registerTestUser } from './helpers'

const API_BASE = process.env.API_BASE_URL || 'http://localhost:3001'

/** Patients are created through a multipart endpoint. */
async function createPatient(token: string): Promise<string> {
  const nationalId = randomUUID().replace(/\D/g, '').slice(0, 10).padEnd(10, '0')
  const form = new FormData()
  form.append('patient', JSON.stringify({
    first_name: 'Critical',
    last_name: 'Result',
    national_id: nationalId,
    phone: generatePhone(),
  }))
  const res = await fetch(`${API_BASE}/api/patients/register`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  })
  const body = (await res.json()) as {
    patientId?: string
    data?: { id?: string }
  }
  return body.patientId ?? body.data?.id ?? ''
}

describe('Lab Results API', () => {
  let patientToken = ''
  let doctorToken = ''
  let doctorId = ''
  let patientId = ''

  beforeAll(async () => {
    const patient = await registerTestUser('patient')
    patientToken = patient.token
    const doctor = await registerTestUser('doctor')
    doctorToken = doctor.token
    doctorId = doctor.user.id
    patientId = await createPatient(doctorToken)
    expect(patientId, 'test patient must be created').toBeTruthy()
  })

  describe('GET /api/lab-results/patient/:patientId/categories', () => {
    it('should reject without auth', async () => {
      const { status } = await api.get('/api/lab-results/patient/test-id/categories')
      expect(status).toBe(401)
    })
  })

  describe('GET /api/lab-results/patient/:patientId', () => {
    it('should reject without auth', async () => {
      const { status } = await api.get('/api/lab-results/patient/test-id')
      expect(status).toBe(401)
    })
  })

  describe('POST /api/lab-results/', () => {
    it('should reject without auth', async () => {
      const { status } = await api.post('/api/lab-results/', {})
      expect(status).toBe(401)
    })
  })

  describe('critical results', () => {
    const createResult = (overrides: Record<string, unknown> = {}) =>
      api.post('/api/lab-results', {
        patient_id: patientId,
        category: 'biochemistry',
        test_name: 'Potassium',
        value: '7.2',
        unit: 'mmol/L',
        is_abnormal: true,
        performed_date: '2026-12-01',
        ...overrides,
      }, doctorToken)

    it('stores a critical result awaiting acknowledgment', async () => {
      const { status, body } = await createResult({ is_critical: true })

      expect(status).toBe(201)
      expect(body.data.isCritical).toBe(true)
      expect(body.data.criticalAcknowledgedAt).toBeNull()
    })

    it('acknowledges a critical result once and is idempotent', async () => {
      const created = await createResult({ is_critical: true })
      const id = created.body.data.id as string

      const ack = await api.post(`/api/lab-results/${id}/acknowledge`, {}, doctorToken)
      expect(ack.status).toBe(200)
      expect(ack.body.data.criticalAcknowledgedAt).toBeTruthy()
      expect(ack.body.data.criticalAcknowledgedBy).toBe(doctorId)

      // A second acknowledgment must not overwrite the original author/time.
      const again = await api.post(`/api/lab-results/${id}/acknowledge`, {}, doctorToken)
      expect(again.status).toBe(200)
      expect(again.body.data.criticalAcknowledgedAt).toBe(ack.body.data.criticalAcknowledgedAt)
    })

    it('rejects acknowledging a non-critical result', async () => {
      const created = await createResult({ is_critical: false })
      const id = created.body.data.id as string

      const ack = await api.post(`/api/lab-results/${id}/acknowledge`, {}, doctorToken)
      expect(ack.status).toBe(400)
    })
  })
})
