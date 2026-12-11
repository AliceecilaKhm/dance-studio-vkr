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
  open?: () => void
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
  const Cell = open ? 'td' : 'label'
  const Actions = open ? 'td' : 'div'
  const formFields = (
    <Fragment key={entry}>
          <Cell>
            {!open && <span>Дата платежа</span>}
            <input
              {...fields}
              aria-label={'Дата оплаты — ' + name}
              type="date" min="1900-01-01" max="9999-12-31"
              name="paymentDate"
              defaultValue={pending?.paymentDate ?? studioDate()}
              required
            />
          </Cell>
          <Cell>
            {!open && <span>Сумма, ₽</span>}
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
          </Cell>
          <Cell>
            {!open && <span>Способ оплаты</span>}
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
          </Cell>
          <Cell>
            {!open && <span>Примечание</span>}
            <input
              {...fields}
              aria-label={'Примечание — ' + name}
              name="note"
              maxLength={1000}
              defaultValue={pending?.note}
            />
          </Cell>
          <Actions>
            <form id={formId} onSubmit={submit}>
              <button disabled={busy}>
                {busy
                  ? 'Сохранение…'
                  : pending
                    ? 'Повторить платёж'
                    : open ? 'Сохранить' : 'Сохранить платёж'}
              </button>
            </form>
            {message && <small role="status">{message}</small>}
          </Actions>
        </Fragment>
  )
  const canPay = Number(plan.balance) > 0 || !!pending
  const settled = plan.status === 'CANCELLED' ? 'Абонемент отменён' : 'Оплачено полностью'
  if (!open) {
    return canPay ? <section className="plan-payment" aria-label="Внести платёж">
      <h3>Внести платёж</h3>{formFields}
    </section> : <p role="status">{message || settled}</p>
  }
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
      {canPay ? formFields : (
        <td colSpan={5}>{settled}{message && <small role="status">{message}</small>}</td>
      )}
    </tr>
  )
}
