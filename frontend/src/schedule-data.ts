import type { Trainer } from './studio-data'
import { fullName } from './studio-data'
export const weekdays = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
]
export const labels = [
  'Воскресенье',
  'Понедельник',
  'Вторник',
  'Среда',
  'Четверг',
  'Пятница',
  'Суббота',
]
export type Slot = {
  id: number
  groupId: number
  trainerId: number
  group: { name: string }
  trainer: Trainer
  weekday: string
  startTime: string
  endTime: string
}
export function slotLabel(s: Slot) {
  return (
    labels[weekdays.indexOf(s.weekday)] +
    ' · ' +
    s.startTime +
    ' · ' +
    s.group.name +
    ' · ' +
    fullName(s.trainer)
  )
}
