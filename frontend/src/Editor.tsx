import { phoneHint, nameHint, personPattern, phonePattern, todayInStudio } from './form-limits'
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { api } from './studio-api'
export type Option = { value: string | number; label: string }
export type Field = {
  name: string
  label: string
  value?: string | number | null
  options?: Option[]
  type?: string
  optional?: boolean
  numeric?: boolean
  step?: string
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  return (
    <dialog
      className="record-modal"
      aria-label={title}
      ref={(n) => {
        if (n && !n.open) n.showModal()
      }}
      onClose={close}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="Закрыть" onClick={close}>
          ×
        </button>
      </header>
      {children}
    </dialog>
  )
}
export default function Editor({
  fields,
  path,
  token,
  method = 'POST',
  saved,
  unchanged,
  children,
  extraData,
  caption = 'Сохранить',
}: {
  children?: ReactNode
  extraData?: (form: FormData) => Record<string, unknown>
  fields: Field[]
  path: string
  token: string
  method?: string
  unchanged?: () => void
  saved: () => void
  caption?: string
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body: Record<string, unknown> = extraData?.(form) ?? {}
    for (const f of fields) {
      const input = String(form.get(f.name) ?? '')
      const raw = f.type === 'password' ? input : input.trim()
      if (!f.optional && !raw) {
        setError('Заполните поле «' + f.label + '».')
        return
      }
      const value = raw ? (f.numeric ? Number(raw) : raw) : null
      if (method === 'PATCH' && (raw === String(f.value ?? '').trim() || (f.numeric && raw !== '' && f.value != null && Number(raw) === Number(f.value)))) continue
      body[f.name] = value
    }
    if (body.startTime !== undefined || body.endTime !== undefined) {
      const start = form.get('startTime'),
        end = form.get('endTime')
      if (start && end && String(start) >= String(end)) {
        setError('Окончание должно быть позже начала.')
        return
      }
    }
    if (!Object.keys(body).length) {
      if (method === 'PATCH') (unchanged ?? saved)()
      return
    }
    setBusy(true)
    setError('')
    try {
      await api(path, token, { method, body: JSON.stringify(body) })
      saved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка сохранения')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset className="edit-fields" disabled={busy}>
        {fields.map((f) => (
          <label key={f.name}>
            {f.label}
            {f.options ? (
              <select
                name={f.name}
                required={!f.optional}
                defaultValue={f.value ?? ''}
              >
                <option value="">Выбрать</option>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={f.name}
                type={f.type ?? 'text'}
                required={!f.optional}
                placeholder={f.type === 'tel' ? '+79991234567' : undefined}
                title={f.type === 'tel' ? phoneHint : f.name.endsWith('Name') ? nameHint : undefined}
                pattern={f.type === 'tel' ? phonePattern : ['firstName','lastName','middleName'].includes(f.name) ? personPattern : undefined}
                min={f.type === 'date' ? (f.name === 'birthDate' ? '1901-01-01':'1900-01-01') : f.name === 'heightCm' ? 1 : f.name === 'shoeSize' ? 0.01 : f.type === 'time' ? '08:00' : undefined}
                max={f.type === 'date' ? (f.name === 'birthDate' ? todayInStudio() : '9999-12-31') : f.type === 'time' ? (f.name === 'startTime' ? '22:59' : '23:00') : undefined}
                step={f.step}
                defaultValue={f.value ?? ''}
              />
            )}
          </label>
        ))}
        {children}
        {error && <p role="alert">{error}</p>}
        <button className="primary">{busy ? 'Сохранение…' : caption}</button>
      </fieldset>
    </form>
  )
}
