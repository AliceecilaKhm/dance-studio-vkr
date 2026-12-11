import type { Person } from './studio-data'
export const kinds = {
  MONTHLY_GROUP: 'Месячный групповой',
  INDIVIDUAL: 'Индивидуальный',
  ONE_TIME: 'Дополнительный',
}
export const statuses = {
  ACTIVE: 'Активен',
  CLOSED: 'Закрыт',
  CANCELLED: 'Отменён',
}
export type Tariff = {
  id: number
  name: string
  type: keyof typeof kinds
  trainerId: number | null
  trainer?: Person | null
  groupId: number | null
  price: string
  lessonCount: number | null
  durationDays: number | null
  isActive: boolean
  group?: { id: number; name: string } | null
}
export type Plan = {
  id: number
  child: Person & {status: string;groupId:number}
  completedLessons: number
  remainingLessons: number | null
  availableToBook: number | null
  childId: number
  tariff: Tariff
  trainer: Person | null
  startDate: string
  endDate: string
  billingMonth: string | null
  discountAmount: string
  finalPrice: string
  paid?: string
  balance?: string
  status: keyof typeof statuses
}
export type Payment = {
  id: number
  amount: string
  paymentDate: string
  method: 'CASH' | 'TRANSFER'
  note: string | null
  requestId: string
}
export const currency = (amount: string | number) =>
  Number(amount).toLocaleString('ru-RU', { style: 'currency', currency: 'RUB' })
export const dateLabel = (iso: string) =>
  iso.slice(0, 10).split('-').reverse().join('.')
export const studioDate = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(
    new Date(),
  )
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Не удалось сохранить данные'
