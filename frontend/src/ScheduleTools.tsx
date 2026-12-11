import { useState } from 'react'
import Editor, { Modal } from './Editor'
import type { Field } from './Editor'
import { api } from './studio-api'
import { fullName, useList } from './studio-data'
import type { Group, Trainer } from './studio-data'
import { studioDate } from './billing-data'
import { weekdays, labels, slotLabel, roomField } from './schedule-data'
import type { Slot, Room } from './schedule-data'
export function SlotForm({
  token,
  slot,
  date,
  hour = 9,
  unchanged,
  saved,
}: {
  token: string
  slot?: Slot
  date?: string
  hour?: number
  unchanged?: () => void
  saved: () => void
}) {
  const groups = useList<Group>('/groups', token),
    trainers = useList<Trainer>('/trainers', token)
  const rooms = useList<Room>('/rooms', token)
  const fields: Field[] = [
    roomField(rooms.items, slot?.roomId),
    ...(!slot ? [{name:'startsOn',label:'Начиная с даты',type:'date',value:date ?? studioDate()}] : []),
    {
      name: 'weekday',
      label: 'Каждую неделю',
      value:
        slot?.weekday ??
        weekdays[new Date((date ?? studioDate()) + 'T12:00:00').getDay()],
      options: weekdays.map((value, i) => ({ value, label: labels[i] })),
    },
    {
      name: 'groupId',
      label: 'Группа',
      numeric: true,
      value: slot?.groupId,
      options: groups.items.map((g) => ({ value: g.id, label: g.name })),
    },
    {
      name: 'trainerId',
      label: 'Назначенный группе преподаватель',
      numeric: true,
      value: slot?.trainerId,
      options: trainers.items.map((t) => ({ value: t.id, label: fullName(t) })),
    },
    {
      name: 'startTime',
      label: 'Начало',
      type: 'time',
      value: slot?.startTime ?? String(hour).padStart(2, '0') + ':00',
    },
    {
      name: 'endTime',
      label: 'Окончание',
      type: 'time',
      value: slot?.endTime ?? String(hour + 1).padStart(2, '0') + ':00',
    },
  ]
  return (
    <>
      <p>
        Действует для повторяющихся занятий. Сохранённые карточки отдельных дат
        сохраняют свои параметры.
      </p>
      {groups.status || trainers.status || rooms.status || (
        <Editor
          token={token}
          saved={saved}
          unchanged={unchanged}
          method={slot ? 'PATCH' : 'POST'}
          path={slot ? '/schedules/' + slot.id : '/schedules'}
          fields={fields}
        />
      )}
    </>
  )
}
export function WeeklySettings({
  token,
  close,
  changed,
}: {
  token: string
  close: () => void
  changed: () => void
}) {
  const [weekday,setWeekday]=useState(''),[groupFilter,setGroupFilter]=useState(''),[trainerFilter,setTrainerFilter]=useState('')
  const groupList=useList<Group>('/groups',token), trainerList=useList<Trainer>('/trainers',token)
  const query=new URLSearchParams()
  if(weekday)query.set('weekday',weekday)
  if(groupFilter)query.set('groupId',groupFilter)
  if(trainerFilter)query.set('trainerId',trainerFilter)

  const slots = useList<Slot>('/schedules?'+query, token),
    [id, select] = useState<number | null>(null),
    [deleting, setDeleting] = useState(false),
    [error, setError] = useState('')
  const slot = slots.items.find((s) => s.id === id)
  function saved() {
    select(null)
    slots.refresh()
    changed()
  }
  async function remove(s: Slot) {
    if (
      !window.confirm(
        'Удалить из постоянного расписания: ' + slotLabel(s) + '?',
      )
    )
      return
    setDeleting(true)
    setError('')
    try {
      await api('/schedules/' + s.id, token, { method: 'DELETE' })
      saved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка удаления')
    } finally {
      setDeleting(false)
    }
  }
  return (
    <Modal title="Постоянное расписание" close={close}>
      {id === null ? (
        <>

<div className="filters"><label>День недели<select value={weekday} onChange={e=>setWeekday(e.target.value)}><option value="">Все дни</option>{weekdays.map((v,i)=><option key={v} value={v}>{labels[i]}</option>)}</select></label>
<label>Группа<select value={groupFilter} onChange={e=>setGroupFilter(e.target.value)}><option value="">Все группы</option>{groupList.items.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
<label>Преподаватель<select value={trainerFilter} onChange={e=>setTrainerFilter(e.target.value)}><option value="">Все преподаватели</option>{trainerList.items.map(t=><option key={t.id} value={t.id}>{fullName(t)}</option>)}</select></label></div>
          <button onClick={() => select(0)}>Добавить строку</button>
          {slots.status || (
            <ul className="rows">
              {slots.items.map((s) => (
                <li key={s.id}>
                  {slotLabel(s)}
                  <button onClick={() => select(s.id)}>Изменить</button>
                  <button disabled={deleting} onClick={() => remove(s)}>
                    Удалить
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <button onClick={() => select(null)}>← К списку</button>
          <SlotForm key={id} token={token} slot={slot} saved={saved} unchanged={() => select(null)} />
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  )
}

export function Rooms({token,close}:{token:string;close:()=>void}) {
  const rooms = useList<Room>('/rooms', token)
  const [roomForm, setRoomForm] = useState(false)
  return <Modal title="Залы студии" close={close}>

            {rooms.status || (rooms.items.length
              ? <ul>{rooms.items.map(room => <li key={room.id}>{room.name}</li>)}</ul>
              : <p>Пока нет залов.</p>)}
            {roomForm ? <Editor token={token} path="/rooms" fields={[{name: 'name', label: 'Название зала'}]}
              saved={() => { rooms.refresh(); setRoomForm(false) }} />
              : <button onClick={() => setRoomForm(true)}>Добавить зал</button>}
          </Modal>
}
