import { Fragment, useId, useState, type FormEvent } from 'react'
import { api, ApiError } from './studio-api'
import { fullName } from './studio-data'
import {
  currency,
  dateLabel,
  errorText,
  statuses,
  studioDate,
  type Plan,
} from './billing-data'

type Transfer = {
  amount: number
  paymentDate: string
  method: 'CASH' | 'TRANSFER'
  note: string
  requestId: string
}
function pendingPayment(key: string): Transfer | null {
  const value = sessionStorage.getItem(key)
  return value ? JSON.parse(value) : null
}
function requestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}

export default function PaymentRow({
  plan,
  token,
  accountId,
  refresh,
  open,
}: {
  plan: Plan
  token: string
  accountId: number
  refresh: () => void
  open: () => void
}) {
  const key = 'studio.pendingPayment.' + accountId + '.' + plan.id
  const [pending, setPending] = useState(() => pendingPayment(key))
  const [entry, setEntry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const formId = useId()
  const name = fullName(plan.child)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    const transfer = pending ?? {
      amount: Number(data.get('amount')),
      paymentDate: String(data.get('paymentDate')),
      method: data.get('method') as Transfer['method'],
      note: String(data.get('note')).trim(),
      requestId: requestId(),
    }
    setBusy(true)
    setMessage('')
    try {
      sessionStorage.setItem(key, JSON.stringify(transfer))
      setPending(transfer)
      await api('/subscriptions/' + plan.id + '/payments', token, {
        method: 'POST',
        body: JSON.stringify(transfer),
      })
      sessionStorage.removeItem(key)
      setPending(null)
      setEntry((n) => n + 1)
      setMessage('Платёж сохранён.')
      refresh()
    } catch (reason) {
      if (
        reason instanceof ApiError &&
        reason.status < 500 &&
        reason.status !== 408
      ) {
        sessionStorage.removeItem(key)
        setPending(null)
        refresh()
        setMessage(errorText(reason))
      } else {
        setMessage('Подтверждение не получено. Повторите этот же платёж.')
      }
    } finally {
      setBusy(false)
    }
  }
  const fields = { form: formId, disabled: busy || !!pending }
  return (
    <tr>
      <th scope="row">
        <button className="bill-link" onClick={open}>
          {name}
        </button>
        <small>
          {plan.tariff.name} · №{plan.id}
        </small>
        <small>
          {dateLabel(plan.startDate)} – {dateLabel(plan.endDate)}
        </small>
        <small>{statuses[plan.status]}</small>
        {plan.remainingLessons !== null && <small>Осталось занятий: {plan.remainingLessons} из {plan.tariff.lessonCount}</small>}
      </th>
      <td>
        <small>Стоимость · {currency(plan.finalPrice)}</small>
        <small>Внесено · {currency(plan.paid ?? 0)}</small>
        <strong>{currency(plan.balance ?? 0)}</strong>
      </td>
      {Number(plan.balance) > 0 || pending ? (
        <Fragment key={entry}>
          <td>
            <input
              {...fields}
              aria-label={'Дата оплаты — ' + name}
              type="date"
              name="paymentDate"
              defaultValue={pending?.paymentDate ?? studioDate()}
              required
            />
          </td>
          <td>
            <input
              {...fields}
              aria-label={'Сумма — ' + name}
              type="number"
              step="0.01"
              min="0.01"
              max={plan.balance}
              name="amount"
              defaultValue={pending?.amount}
              required
            />
          </td>
          <td>
            <select
              {...fields}
              aria-label={'Способ оплаты — ' + name}
              name="method"
              defaultValue={pending?.method ?? ''}
              required
            >
              <option value="">Выбрать</option>
              <option value="CASH">Наличные</option>
              <option value="TRANSFER">Перевод</option>
            </select>
          </td>
          <td>
            <input
              {...fields}
              aria-label={'Примечание — ' + name}
              name="note"
              maxLength={1000}
              defaultValue={pending?.note}
            />
          </td>
          <td>
            <form id={formId} onSubmit={submit}>
              <button disabled={busy}>
                {busy
                  ? 'Сохранение…'
                  : pending
                    ? 'Повторить платёж'
                    : 'Сохранить'}
              </button>
            </form>
            {message && <small role="status">{message}</small>}
          </td>
        </Fragment>
      ) : (
        <td colSpan={5}>
          {plan.status === 'CANCELLED'
            ? 'Абонемент отменён'
            : 'Оплачено полностью'}
          {message && <small role="status">{message}</small>}
        </td>
      )}
    </tr>
  )
}
