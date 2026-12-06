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
export type Room = { id: number; name: string }

export function roomField(rooms: Room[], value?: number | null) {
  return {
    name: 'roomId', label: 'Зал', numeric: true, value,
    options: rooms.map(room => ({ value: room.id, label: room.name })),
  }
}

export type Slot = {
  roomId: number | null
  roomName: string | null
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
    [fullName(s.trainer), s.roomName].filter(Boolean).join(' · ')
  )
}
