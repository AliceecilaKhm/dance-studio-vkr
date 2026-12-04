import { api, ApiError } from './studio-api'

export function attendancePath(key: string) {
  if (key.startsWith('lesson-')) return '/lessons/' + key.slice(7) + '/attendance'
  const [slot, date] = key.split('/')
  return '/schedules/' + slot + '/occurrences/' + date + '/attendance'
}

// The current API identifies the assigned teacher when it authorizes the roster read.
export async function ownedLessons(keys: string[], token: string, signal: AbortSignal) {
  const permitted = new Set<string>()
  let index = 0
  async function check() {
    while (index < keys.length && !signal.aborted) {
      const key = keys[index++]
      try {
        await api(attendancePath(key), token, { signal })
        permitted.add(key)
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 403)) throw error
      }
    }
  }
  await Promise.all(Array.from({length: Math.min(3, keys.length)}, check))
  return permitted
}
