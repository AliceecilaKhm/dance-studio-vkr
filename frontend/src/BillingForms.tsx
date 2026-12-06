import { useState, type FormEvent, type ReactNode } from 'react'
import { api } from './studio-api'
import {
  fullName,
  useList,
  type Group,
  type Student,
  type Trainer,
} from './studio-data'
import {
  currency,
  errorText,
  kinds,
  studioDate,
  type Tariff,
} from './billing-data'

type Body = Record<string, string | number | boolean>
function SaveForm({
  token,
  path,
  method = 'POST',
  payload,
  saved,
  children,
  disabled,
}: {
  token: string
  path: string
  method?: string
  payload: (data: FormData) => Body
  saved: () => void
  children: ReactNode
  disabled?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const body = payload(new FormData(event.currentTarget))
    if (Object.keys(body).length === 0) {
      saved()
      return
    }
    setBusy(true)
    setError('')
    try {
      await api(path, token, { method, body: JSON.stringify(body) })
      saved()
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="edit-fields">
        {children}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={disabled}>
          {busy ? 'Сохранение…' : 'Сохранить'}
        </button>
      </fieldset>
    </form>
  )
}

export function TariffForm({
  token,
  tariff,
  admin,
  saved,
}: {
  token: string
  admin: boolean
  tariff?: Tariff
  saved: () => void
}) {
  const groups = useList<Group>('/groups', token)
  const [type, setType] = useState<Tariff['type']>(
    tariff?.type ?? (admin ? 'MONTHLY_GROUP' : 'INDIVIDUAL'),
  )
  const monthly = type === 'MONTHLY_GROUP'
  function payload(data: FormData) {
    const name = String(data.get('name')).trim()
    const price = Number(data.get('price'))
    const body: Body = {}
    if (tariff) {
      if (name !== tariff.name) body.name = name
      if (price !== Number(tariff.price)) body.price = price
      const isActive = data.get('isActive') === 'yes'
      if (isActive !== tariff.isActive) body.isActive = isActive
    } else {
      Object.assign(body, { name, price, type })
      for (const key of ['groupId', 'lessonCount', 'durationDays']) {
        if (data.get(key)) body[key] = Number(data.get(key))
      }
    }
    return body
  }
  return (
    <SaveForm
      token={token}
      path={tariff ? '/tariffs/' + tariff.id : '/tariffs'}
      method={tariff ? 'PATCH' : 'POST'}
      payload={payload}
      saved={saved}
    >
      <label>
        Название
        <input
          name="name"
          required
          maxLength={150}
          defaultValue={tariff?.name}
        />
      </label>
      <label>
        Стоимость, ₽
        <input
          name="price"
          type="number"
          step="0.01"
          min="0"
          max="9999999999.99"
          required
          defaultValue={tariff?.price}
        />
      </label>
      {tariff ? (
        <label>
          Состояние
          <select name="isActive" defaultValue={tariff.isActive ? 'yes' : 'no'}>
            <option value="yes">Действует</option>
            <option value="no">В архиве</option>
          </select>
        </label>
      ) : (
        <>
          <label>
            Тип тарифа
            <select
              value={type}
              onChange={(e) => setType(e.target.value as Tariff['type'])}
            >
              {Object.entries(kinds).filter(([value]) => admin || value !== 'MONTHLY_GROUP').map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Группа
            <select name="groupId" required={monthly} defaultValue="">
              <option value="">
                {monthly ? 'Выберите группу' : 'Все группы'}
              </option>
              {groups.items
                .filter((g) => g.status === 'ACTIVE')
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </select>
          </label>
          {groups.status && <p role="status">{groups.status}</p>}
          {!monthly && <label>
            Количество занятий
            <input
              name="lessonCount"
              type="number"
              min="1"
              placeholder="По желанию"
            />
          </label>}
          {monthly ? (
            <small>
              При сохранении ученикам группы будут выданы абонементы за текущий
              месяц.
            </small>
          ) : (
            <label>
              Срок действия, дней
              <input
                name="durationDays"
                type="number"
                min="1"
                max="36500"
                placeholder="По желанию"
              />
            </label>
          )}
        </>
      )}
    </SaveForm>
  )
}

function TrainerField({ token }: { token: string }) {
  const trainers = useList<Trainer>('/trainers', token)
  return (
    <label>
      Преподаватель
      <select name="trainerId" required defaultValue="">
        <option value="">Выберите преподавателя</option>
        {trainers.items.map((t) => (
          <option key={t.id} value={t.id}>
            {fullName(t)}
          </option>
        ))}
      </select>
      {trainers.status}
    </label>
  )
}

export function SubscriptionForm({
  token,
  admin,
  tariffs,
  saved,
}: {
  token: string
  admin: boolean
  tariffs: Tariff[]
  saved: () => void
}) {
  const [id, setId] = useState('')
  const [start, setStart] = useState(studioDate)
  const students = useList<Student>('/children', token)
  const extras = tariffs.filter((t) => t.isActive && t.type !== 'MONTHLY_GROUP')
  const tariff = extras.find((t) => t.id === Number(id))
  const eligible = students.items.filter(
    (s) =>
      s.status === 'ACTIVE' &&
      (!tariff?.groupId || tariff.groupId === s.groupId),
  )
  function payload(data: FormData): Body {
    const body: Body = {
      tariffId: Number(id),
      childId: Number(data.get('childId')),
      startDate: start,
    }
    if (data.get('endDate')) body.endDate = String(data.get('endDate'))
    if (admin) {
      if (!tariff?.trainerId) body.trainerId = Number(data.get('trainerId'))
      if (data.get('discountAmount'))
        body.discountAmount = Number(data.get('discountAmount'))
    }
    return body
  }
  if (!extras.length)
    return (
      <p>
        Для оформления нужен действующий совмещённый или индивидуальный тариф. Создайте его во вкладке «Тарифы».
      </p>
    )
  return (
    <SaveForm
      token={token}
      path="/subscriptions"
      payload={payload}
      saved={saved}
      disabled={!tariff || !eligible.length}
    >
      <label>
        Тариф
        <select value={id} onChange={(e) => setId(e.target.value)} required>
          <option value="">Выберите тариф</option>
          {extras.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} · {currency(t.price)}{t.trainer ? ' · ' + fullName(t.trainer) : ''}
            </option>
          ))}
        </select>
      </label>
      <label>
        Ученик
        <select
          key={id}
          name="childId"
          required
          disabled={!tariff}
          defaultValue=""
        >
          <option value="">Выберите ученика</option>
          {eligible.map((s) => (
            <option key={s.id} value={s.id}>
              {fullName(s)}
            </option>
          ))}
        </select>
      </label>
      {students.status && <p role="status">{students.status}</p>}
      {tariff && !students.status && !eligible.length && (
        <p>Для этого тарифа нет активных учеников.</p>
      )}
      <label>
        Начало действия
        <input
          type="date"
          required
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>
      {tariff &&
        (tariff.type === 'INDIVIDUAL' && !tariff.durationDays ? (
          <label>
            Окончание действия
            <input type="date" min={start} name="endDate" required />
          </label>
        ) : (
          <small>Срок в днях по тарифу · {tariff.durationDays ?? 1}</small>
        ))}
      {admin && (
        <>
          {tariff?.trainer ? <p>Преподаватель · {fullName(tariff.trainer)}</p> : <TrainerField token={token} />}
          <label>
            Скидка, ₽
            <input
              name="discountAmount"
              type="number"
              min="0"
              max={tariff?.price}
              step="0.01"
              placeholder="0"
            />
          </label>
        </>
      )}
    </SaveForm>
  )
}
