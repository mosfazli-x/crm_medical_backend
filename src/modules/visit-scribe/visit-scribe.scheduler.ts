import type { DB } from '../../db/client'
import { env } from '../../config/env'
import { VisitScribeService } from './visit-scribe.service'

/**
 * In-process maintenance for the visit scribe: recovers interrupted background
 * jobs once on startup and deletes expired temporary audio files.
 *
 * The clinic runs a single Node process, so a self-rearming `setTimeout` is
 * used instead of an external cron dependency (same pattern as the SMS
 * broadcast scheduler). Background transcription/extraction jobs themselves
 * are in-process promises; after a restart their sessions are marked failed by
 * `recoverInterruptedSessions()` so the clinician can retry.
 */

export interface VisitScribeSchedulerOptions {
  /** How often to purge expired audio. Default 60 minutes. */
  intervalMs?: number
  /** Run recovery + cleanup immediately on start. Default true. */
  runOnStart?: boolean
  /** Injected for tests; defaults to a real service bound to the DB. */
  service?: Pick<VisitScribeService, 'cleanupExpiredAudio' | 'recoverInterruptedSessions'>
}

export interface VisitScribeSchedulerHandle {
  stop: () => void
}

const DEFAULT_INTERVAL_MS = 60 * 60 * 1000

export function startVisitScribeAudioCleanupScheduler(
  db: DB,
  options: VisitScribeSchedulerOptions = {},
): VisitScribeSchedulerHandle | null {
  if (!env.VISIT_SCRIBE_ENABLED) {
    console.log('[visit-scribe-scheduler] disabled via VISIT_SCRIBE_ENABLED')
    return null
  }

  const intervalMs = Math.max(60_000, options.intervalMs ?? DEFAULT_INTERVAL_MS)
  const service =
    options.service ?? new VisitScribeService(db)

  let timer: NodeJS.Timeout | null = null
  let stopped = false
  let running = false

  const runTick = async (trigger: 'startup' | 'schedule') => {
    if (running) return
    running = true
    try {
      if (trigger === 'startup') {
        const recovered = await service.recoverInterruptedSessions()
        if (recovered.recovered > 0) {
          console.log(
            `[visit-scribe-scheduler] marked ${recovered.recovered} interrupted session(s) as failed`,
          )
        }
      }
      const stats = await service.cleanupExpiredAudio()
      if (stats.deleted > 0) {
        console.log(
          `[visit-scribe-scheduler] ${trigger} tick deleted ${stats.deleted} expired audio file(s)`,
        )
      }
    } catch (error) {
      console.error(
        '[visit-scribe-scheduler] tick failed:',
        error instanceof Error ? error.message : error,
      )
    } finally {
      running = false
    }
  }

  const arm = () => {
    if (stopped) return
    timer = setTimeout(async () => {
      await runTick('schedule')
      arm()
    }, intervalMs)
    timer.unref?.()
  }

  arm()
  if (options.runOnStart ?? true) {
    void runTick('startup')
  }

  console.log(
    `[visit-scribe-scheduler] started; cleaning expired audio every ${Math.round(intervalMs / 60_000)}m`,
  )

  return {
    stop: () => {
      stopped = true
      if (timer) clearTimeout(timer)
      timer = null
    },
  }
}
