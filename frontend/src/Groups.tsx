import {
  GroupForm,
  StudentForm,
  TrainerForm,
  TrainerCard,
} from './DirectoryForms'
import type { TrainerRecord } from './DirectoryForms'
import { useState } from 'react'
import { childStatus, fullName, useList } from './studio-data'
import type { Group, Student, Trainer } from './studio-data'

import PaymentRow, { type Payments, type PaymentDraft } from './PaymentRow'
type PaymentProps = {
  payments: Payments
  change: (key: string, value: PaymentDraft) => void
}
function StudentCard({
  student,
  group,
  close,
}: {
  student: Student
  group: string
  close: () => void
}) {
  const fields = [
    ['Группа', group],
    [
      'Дата рождения',
      student.birthDate?.slice(0, 10).split('-').reverse().join('.'),
    ],
    ['Рост, см', student.heightCm],
    ['Размер обуви', student.shoeSize],
    ['Статус', student.status === 'ACTIVE' ? 'Активен' : 'Неактивен'],
  ]
  return (
    <dialog
      ref={(n) => {
        if (n && !n.open) n.showModal()
      }}
      onClose={close}
      aria-labelledby="student-title"
    >
      <p className="eyebrow">Карточка ученика</p>
      <h2 id="student-title">{fullName(student)}</h2>
      <dl className="facts">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
      <button onClick={close}>Закрыть</button>
    </dialog>
  )
}
function StudentRows({
  students,
  group,
  edit,
}: {
  edit?: (student: Student) => void
  students: Student[]
  group?: string
}) {
  const [selected, select] = useState<Student | null>(null)
  return (
    <>
      <ul className="rows people-list">
        {students.map((s) => (
          <li key={s.id}>
            <div>
              <strong>{fullName(s)}</strong>
              {!group && <small>{s.group?.name}</small>}
            </div>
            <div className="row-actions">
            {edit && <button onClick={() => edit(s)}>Изменить</button>}
            <button
              onClick={() => select(s)}
              aria-label={'Открыть карточку: ' + fullName(s)}
            >
              Карточка ученика
            </button>
            </div>
          </li>
        ))}
      </ul>
      {selected && (
        <StudentCard
          student={selected}
          group={group ?? selected.group?.name ?? '—'}
          close={() => select(null)}
        />
      )}
    </>
  )
}
export function Students({ token, admin }: { token: string; admin: boolean }) {
  const groups = useList<Group>('/groups', token)
  const [search, setSearch] = useState(''),
    [group, setGroup] = useState(''),
    [statusFilter, setFilter] = useState('')
  const params = new URLSearchParams()
  if (search.trim()) params.set('search', search.trim())
  if (group) params.set('groupId', group)
  if (statusFilter) params.set('status', statusFilter)
  const students = useList<Student>('/children?' + params, token)
  const [editing, setEditing] = useState<Student | 'new' | null>(null)
  return (
    <>
      <div className="filters">
        <label>
          Поиск по имени или фамилии
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label>
          Группа
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Все группы</option>
            {groups.items.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Статус
          <select
            value={statusFilter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">Все статусы</option>
            {childStatus.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {admin && (
        <button onClick={() => setEditing('new')}>Добавить ученика</button>
      )}
      {students.status ||
        (!students.items.length ? (
          <p>Ученики не найдены.</p>
        ) : (
          <StudentRows
            students={students.items}
            edit={admin ? setEditing : undefined}
          />
        ))}
      {editing && (
        <StudentForm
          token={token}
          student={editing === 'new' ? undefined : editing}
          groups={groups.items}
          close={() => setEditing(null)}
          saved={() => {
            setEditing(null)
            students.refresh()
          }}
        />
      )}
    </>
  )
}
export function Trainers({ token, admin }: { token: string; admin: boolean }) {
  const trainers = useList<TrainerRecord>('/trainers', token)
  const [editing, setEditing] = useState<Trainer | 'new' | null>(null),
    [id, select] = useState<number | null>(null)
  const selected = trainers.items.find((t) => t.id === id)
  return (
    <>

      {admin && (
  <button onClick={() => setEditing('new')}>
    Добавить преподавателя
  </button>
)}
      {trainers.status || (
        <ul className="rows people-list">
          {trainers.items.map((t) => (
            <li key={t.id}>
              <div>
                <strong>{fullName(t)}</strong>
                <small>
                  {t.specialization} · {t.phone}
                </small>
              </div>
              <div className="row-actions">
              <button onClick={() => select(t.id)}>Карточка и группы</button>
              {admin && <button onClick={() => setEditing(t)}>Изменить</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <TrainerCard
          trainer={selected}
          token={token}
          admin={admin}
          close={() => select(null)}
          changed={trainers.refresh}
        />
      )}
      {editing && (
        <TrainerForm
          token={token}
          trainer={editing === 'new' ? undefined : editing}
          close={() => setEditing(null)}
          saved={() => {
            setEditing(null)
            trainers.refresh()
          }}
        />
      )}
    </>
  )
}
export default function Groups({
  accountId,
  token,
  payments,
  admin,
  change,
}: { accountId: number; token: string; admin: boolean } & PaymentProps) {
  const { items, status, refresh } = useList<Group>('/groups', token)
  const [query, setQuery] = useState('')
  const visible = items.filter(g => g.name.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')))
  const [editGroup, setEditGroup] = useState(false)
  const [id, select] = useState<number | null>(null)
  const [tab, setTab] = useState('Состав группы')
  const [month, setMonth] = useState(() => {
    const today = new Date()
    return (
      today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0')
    )
  })
  const group = items.find((g) => g.id === id)
  if (!group)
    return (
      <>
        <div className="group-tools">
          <strong>Все группы · {items.length}</strong>
          <input type="search" aria-label="Поиск по названию группы" placeholder="Поиск по названию" value={query} onChange={event => setQuery(event.target.value)} />
          {admin && <button onClick={() => setEditGroup(true)}>Новая группа</button>}
        </div>
        {editGroup && (
          <GroupForm
            token={token}
            close={() => setEditGroup(false)}
            saved={() => {
              setEditGroup(false)
              refresh()
            }}
          />
        )}
        {status ||
          (!visible.length ? (
            items.length ? 'Группы с таким названием не найдены.' : 'Пока нет групп.'
          ) : (
            <div className="group-grid">
              {visible.map((g) => (
                <button
                  className="group-tile"
                  data-cover={(g.id - 1) % 4}
                  key={g.id}
                  onClick={() => {
                    select(g.id)
                    setTab('Состав группы')
                  }}
                >
                  <span className="group-cover" aria-hidden="true"><i /><i /><i /></span>
                  <span className="group-copy"><small>
                    {g.status === 'ACTIVE'
                      ? 'Активная группа'
                      : 'Архивная группа'}
                  </small>
                  <strong>{g.name}</strong>
                  <span>
                    Учеников · {g.children.length} <b aria-hidden="true">↗</b>
                  </span></span>
                </button>
              ))}
            </div>
          ))}
      </>
    )
  return (
    <>
      <button className="back" onClick={() => select(null)}>
        ← К списку групп
      </button>
      <h2>{group.name}</h2>
      {admin && (
        <button onClick={() => setEditGroup(true)}>Изменить группу</button>
      )}
      {editGroup && (
        <GroupForm
          group={group}
          token={token}
          close={() => setEditGroup(false)}
          saved={() => {
            setEditGroup(false)
            refresh()
          }}
        />
      )}
      <nav className="tabs" aria-label="Раздел группы">
        {['Состав группы', 'Оплата'].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      {tab === 'Состав группы' ? (
        group.children.length ? (
          <StudentRows students={group.children} group={group.name} />
        ) : (
          <p>В группе пока нет учеников.</p>
        )
      ) : (
        <section>
          <label className="month">
            Месяц оплаты
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </label>
          <p>
            Сохранённые оплаты доступны при следующем входе под этим логином в этом браузере.
          </p>
          {!group.children.length && <p>В группе пока нет учеников.</p>}
          {month && group.children.length > 0 && (
            <div className="payment-scroll" role="region" aria-label="Оплата учеников" tabIndex={0}>
              <table className="payment-table">
                <thead><tr>{['ФИО ученика', 'Дата оплаты', 'Сумма, ₽', 'Способ', 'Примечание', 'Сохранение'].map(label =>
                  <th scope="col" key={label}>{label}</th>
                )}</tr></thead>
                <tbody>{group.children.map(s => {
                  const key = [group.id, s.id, month].join('/')
                  return <PaymentRow key={key} accountId={accountId} rowKey={key}
                    name={fullName(s)} draft={payments[key]} change={value => change(key, value)} />
                })}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  )
}
