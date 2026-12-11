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

import { MessengerDirectory, ParentCard } from './Parents'
import { GroupBilling } from './SubscriptionList'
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
    ['Телефон', student.phone],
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
const columns = { heightCm: 'Рост, см', shoeSize: 'Размер обуви', phone: 'Телефон ученика', birthDate: 'Дата рождения' }
type Column = keyof typeof columns
function StudentRows({
  column,
  token,
  students,
  group,
  edit,
}: {
  token: string
  column?: Column | ''
  edit?: (student: Student) => void
  students: Student[]
  group?: string
}) {
  const [selected, select] = useState<Student | null>(null)
  const [family, setFamily] = useState<Student | null>(null)
  return (
    <>
      <ul className="rows people-list">
        {students.map((s) => (
          <li key={s.id}>
            <div>
              <strong>{fullName(s)}</strong>
              {column && <small>{columns[column]} · {column === 'birthDate' ? s.birthDate?.slice(0,10).split('-').reverse().join('.') ?? '—' : s[column] ?? '—'}</small>}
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
            <button onClick={() => setFamily(s)} aria-label={'Родители: ' + fullName(s)}>Родители</button>
            </div>
          </li>
        ))}
      </ul>
      {family && <ParentCard editable={!!edit} token={token} student={family} close={() => setFamily(null)} />}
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
  const [messenger,setMessenger] = useState('')
  const directory = useList<{id:number;name:string}>('/messengers',token)
  const [parentName,setParentName] = useState('')
  const [parentPhone,setParentPhone] = useState('')
  const [column,setColumn] = useState<Column | ''>('')
  const params = new URLSearchParams()
  if (messenger === 'asc' || messenger === 'desc') params.set('messengerOrder',messenger)
  else if (messenger) params.set('messengerId',messenger)
  if (parentName.trim()) params.set('parentName', parentName.trim())
  if (parentPhone.trim()) params.set('parentPhone', parentPhone.trim())
  if (search.trim()) params.set('search', search.trim())
  if (group) params.set('groupId', group)
  if (statusFilter) params.set('status', statusFilter)
  const students = useList<Student>('/children?' + params, token)
  const [editing, setEditing] = useState<Student | 'new' | null>(null)
  return (
    <>
      <div className="student-filters" aria-label="Фильтры по ученикам">
        <label>Показать в списке<select value={column} onChange={e=>setColumn(e.target.value as Column | '')}>
          <option value="">Только основные данные</option>
          {Object.entries(columns).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select></label>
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
      <div className="student-filters" aria-label="Фильтры по родителям">
        <label>
          ФИО родителя<input value={parentName} onChange={e=>setParentName(e.target.value)} />
        </label>
        <label>Телефон родителя<input type="tel" value={parentPhone} onChange={e=>setParentPhone(e.target.value)} /></label>
        <label>Мессенджер родителя<select value={messenger} onChange={e=>setMessenger(e.target.value)}><option value="">Все</option><option value="asc">По названию А–Я</option><option value="desc">По названию Я–А</option>{directory.items.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        {admin && <MessengerDirectory token={token} refresh={directory.refresh}/>}
      </div>
      {admin && (
        <button onClick={() => setEditing('new')}>Добавить ученика</button>
      )}
      {students.status ||
        (!students.items.length ? (
          <p>Ученики не найдены.</p>
        ) : (
          <StudentRows token={token} column={column}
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
  const [editing, setEditing] = useState<Trainer | null>(null),
    [id, select] = useState<number | null>(null)
  const selected = trainers.items.find((t) => t.id === id)
  return (
    <>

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
          trainer={editing}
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
  admin,
}: { accountId: number; token: string; admin: boolean }) {
  const { items, status, refresh } = useList<Group>('/groups', token)
  const [query, setQuery] = useState('')
  const visible = items.filter(g => g.name.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')))
  const [editGroup, setEditGroup] = useState(false)
  const [id, select] = useState<number | null>(null)
  const [tab, setTab] = useState('Состав группы')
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
        {(admin ? ['Состав группы', 'Оплата'] : ['Состав группы']).map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      {tab === 'Состав группы' ? (
        group.children.length ? (
          <StudentRows token={token} students={group.children} group={group.name} />
        ) : (
          <p>В группе пока нет учеников.</p>
        )
      ) : (
        <GroupBilling key={group.id} group={group} token={token} accountId={accountId} />
      )}
    </>
  )
}
