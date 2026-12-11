import { useState, type FormEvent } from 'react'
import type { Room } from './schedule-data'
import { SlotForm } from './ScheduleTools'
import { Modal } from './Editor'
import { api } from './studio-api'
import { fullName, useList } from './studio-data'
import { errorText, type Plan } from './billing-data'

type Props = { date: string; hour: number; admin: boolean; token: string; saved: () => void; close: () => void }
type ExtraType = 'INDIVIDUAL' | 'ONE_TIME'
export function ExtraForm({ type, date, hour, token, saved, existing }: Omit<Props,'close'|'admin'> & {
  type: ExtraType; existing?: { roomId?:number | null; id:number; trainerId:number; ids:number[]; startTime:string; endTime:string }
}) {
  const plans = useList<Plan>(existing ? '/subscriptions' : '/subscriptions?status=ACTIVE', token)
  const rooms = useList<Room>('/rooms', token)
  const [day, setDay] = useState(date)
  const [ids, setIds] = useState<number[]>(existing?.ids ?? [])
  const [recurring, setRecurring] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const eligible = plans.items.filter(p => p.trainer && (!existing || p.trainer.id === existing.trainerId) && p.tariff.type === type && (existing?.ids.includes(p.id) || (p.status === 'ACTIVE' &&
    p.startDate.slice(0,10) <= day && day <= p.endDate.slice(0,10) &&
    (p.availableToBook === null || p.availableToBook > 0) && p.child.status !== 'INACTIVE')))
  const selected = eligible.filter(p=>ids.includes(p.id))
  const individual = type === 'INDIVIDUAL'
  function toggle(p: Plan) {
    setIds(current => individual ? [p.id] : current.includes(p.id) ? current.filter(id=>id!==p.id) : [...current,p.id])
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !selected.length) return
    const data = new FormData(event.currentTarget)
    const roomId = Number(data.get('roomId'))
    if (!roomId) { setError('Выберите зал для занятия'); return }
    const startTime = String(data.get('startTime')), endTime = String(data.get('endTime'))
    if (startTime >= endTime) {setError('Окончание должно быть позже начала');return}
    setBusy(true)
    setError('')
    try {
      const subscriptionIds = selected.map(p=>p.id)
      const rosterChanged = !existing || subscriptionIds.length !== existing.ids.length || subscriptionIds.some(id => !existing.ids.includes(id))
      if (existing && roomId === (existing.roomId ?? null) && day === date && startTime === existing.startTime && endTime === existing.endTime &&
          !rosterChanged) { saved(); return }
      await api(existing ? '/schedules/extra/' + existing.id : '/schedules/extra', token, {
        method:existing ? 'PATCH' : 'POST',
        body: JSON.stringify(existing ? {lessonDate:day,startTime,endTime,roomId,...(rosterChanged ? {subscriptionIds} : {})} : {
          type,date:day,roomId,startTime,endTime,subscriptionIds,...(recurring ? {repeatUntil:data.get('repeatUntil')} : {})
        })
      })
      saved()
    } catch (reason) { setError(errorText(reason)) }
    finally { setBusy(false) }
  }
  const lastDay = day ? new Date(Date.parse(day+'T00:00:00Z') + 365*86400000).toISOString().slice(0,10) : undefined
  const clock = (h: number) => String(h).padStart(2,'0') + ':00'
  return <form onSubmit={submit}><fieldset disabled={busy} className="edit-fields">
    <label>Дата занятия<input type="date" min="1900-01-01" max="9999-12-31" required value={day} onChange={e=>{setDay(e.target.value); if (!existing) setIds([])}}/></label>
    <div className="pair"><label>Начало<input name="startTime" min="08:00" max="22:59" required type="time" defaultValue={existing?.startTime ?? clock(hour)}/></label>
    <label>Окончание<input name="endTime" min="08:00" max="23:00" required type="time" defaultValue={existing?.endTime ?? (hour === 23 ? '23:59' : clock(hour+1))}/></label></div>
    {rooms.status ? <p role="status">{rooms.status}</p> : <label>Зал<select required name="roomId" defaultValue={existing?.roomId ?? ''}>
      <option value="" disabled>{rooms.items.length ? 'Выберите зал' : 'Администратору нужно добавить зал'}</option>
      {rooms.items.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
    </select></label>}
    {!existing && <label className="recurrence-choice"><input type="checkbox" checked={recurring} onChange={e=>setRecurring(e.target.checked)}/>Сделать постоянным</label>}
    {recurring && <label>Повторять каждую неделю до<input key={day} name="repeatUntil" type="date" min={day} max={day ? new Date(Date.parse(day+'T00:00:00Z')+366*86400000).toISOString().slice(0,10) : undefined} defaultValue={lastDay} required/></label>}
    {recurring && <small>Первое занятие бронируется сейчас. Для следующих встреч абонемент подбирается при проведении.</small>}
    <fieldset className="extra-roster"><legend>{individual ? 'Ученик и абонемент' : 'Ученики и абонементы'}</legend>
      {plans.status ? <p role="status">{plans.status}</p> : eligible.length === 0 ?
        <p>На эту дату нет подходящих абонементов со свободными занятиями.</p> :
        eligible.map(p => <label key={p.id}><input name="booking" type={individual ? 'radio' : 'checkbox'} checked={ids.includes(p.id)}
          disabled={!individual && selected.some(s => s.trainer?.id !== p.trainer?.id || (s.childId === p.childId && s.id !== p.id))}
          onChange={()=>toggle(p)}/><span><strong>{fullName(p.child)}</strong><small>{p.tariff.name} · №{p.id} · {fullName(p.trainer!)}
          {p.availableToBook !== null && ' · Можно запланировать: ' + p.availableToBook}</small></span></label>)}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <button className="primary" disabled={!selected.length || !!plans.status || !!rooms.status}>{busy ? 'Сохранение…' : existing ? 'Сохранить' : 'Добавить в расписание'}</button>
  </fieldset></form>
}
export default function LessonDraft(props: Props) {
  const [type, setType] = useState<ExtraType|'GROUP'>('INDIVIDUAL')
  return <Modal title="Новое занятие" close={props.close}>
    <label>Вид занятия<select value={type} onChange={e=>setType(e.target.value as typeof type)}>
      <option value="INDIVIDUAL">Индивидуальное</option><option value="ONE_TIME">Дополнительное</option>
      {props.admin && <option value="GROUP">Постоянное групповое</option>}
    </select></label>
    {type === 'GROUP' ? <SlotForm token={props.token} date={props.date} hour={props.hour} saved={props.saved}/> :
      <ExtraForm key={type} {...props} type={type}/>}
  </Modal>
}
