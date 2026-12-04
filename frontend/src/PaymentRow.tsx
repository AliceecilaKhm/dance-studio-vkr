import { useEffect, useId, useState, type FormEvent } from 'react'
import { readPayment, savePayment, type PaymentDraft } from './studio-local'

export type { PaymentDraft } from './studio-local'
export type Payments = Record<string, PaymentDraft>
const blank: PaymentDraft = { date: '', amount: '', method: '', note: '' }

type Props = {
  accountId: number
  rowKey: string
  name: string
  draft?: PaymentDraft
  change: (value: PaymentDraft) => void
}

export default function PaymentRow({ accountId, rowKey, name, draft, change }: Props) {
  const formId = useId()
  const [stored, setStored] = useState<PaymentDraft>()
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    readPayment(accountId, rowKey).then(value => {
      if (active) { setStored(value); setReady(true); setError('') }
    }).catch(() => { if (active) setError('Не удалось прочитать оплату в этом браузере.') })
    return () => { active = false }
  }, [accountId, rowKey, retry])

  const value = draft ?? stored ?? blank
  const saved = stored && stored.amount === value.amount && stored.date === value.date &&
    stored.method === value.method && stored.note === value.note
  const fields = { form: formId, disabled: !ready || busy }
  function update(field: keyof PaymentDraft, text: string) {
    setError('')
    change({ ...value, [field]: text })
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy || saved) return
    setBusy(true)
    setError('')
    try {
      await savePayment(accountId, rowKey, value)
      setStored(value)
    } catch { setError('Не удалось сохранить. Проверьте свободное место и повторите.') }
    finally { setBusy(false) }
  }
  if (!ready) return <tr><th scope="row">{name}</th><td colSpan={5}>
    {error ? <span role="alert">{error} <button onClick={() => {setError(''); setRetry(n => n + 1)}}>Повторить</button></span> : 'Загрузка оплаты…'}
  </td></tr>
  return <tr>
    <th scope="row">{name}</th>
    <td><input {...fields} aria-label={`Дата оплаты — ${name}`} required type="date" value={value.date} onChange={e => update('date', e.target.value)} /></td>
    <td><input {...fields} aria-label={`Сумма — ${name}`} required type="number" step="0.01" min="0.01" value={value.amount} onChange={e => update('amount', e.target.value)} /></td>
    <td><select {...fields} aria-label={`Способ оплаты — ${name}`} required value={value.method} onChange={e => update('method', e.target.value)}>
      <option value="">Выбрать</option><option>Наличные</option><option>Перевод</option>
    </select></td>
    <td><input {...fields} aria-label={`Примечание — ${name}`} value={value.note} onChange={e => update('note', e.target.value)} /></td>
    <td><form id={formId} onSubmit={submit}>
      <button disabled={!ready || busy || !!saved}>{busy ? 'Сохраняем…' : saved ? 'Сохранено' : 'Сохранить'}</button>
    </form>
    {error && <small role="alert">{error}</small>}
    </td>
  </tr>
}
