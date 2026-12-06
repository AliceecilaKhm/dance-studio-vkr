import { useState, type FormEvent } from 'react'
import { SlotForm } from './ScheduleTools'
import { Modal } from './Editor'
import { api } from './studio-api'
import { fullName, useList } from './studio-data'
import { errorText, type Plan } from './billing-data'

type Props = { date: string; hour: number; admin: boolean; token: string; saved: () => void; close: () => void }
type ExtraType = 'INDIVIDUAL' | 'ONE_TIME'
function ExtraForm({ type, date, hour, token, saved }: Omit<Props,'close'|'admin'> & {type: ExtraType}) {
  const plans = useList<Plan>('/subscriptions?status=ACTIVE', token)
  const [day, setDay] = useState(date)
  const [ids, setIds] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const eligible = plans.items.filter(p => p.trainer && p.tariff.type === type &&
    p.startDate.slice(0,10) <= day && day <= p.endDate.slice(0,10) &&
    (p.availableToBook === null || p.availableToBook > 0) && p.child.status !== 'INACTIVE')
  const selected = eligible.filter(p=>ids.includes(p.id))
  const individual = type === 'INDIVIDUAL'
  function toggle(p: Plan) {
    setIds(current => individual ? [p.id] : current.includes(p.id) ? current.filter(id=>id!==p.id) : [...current,p.id])
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !selected.length) return
    const data = new FormData(event.currentTarget)
    const startTime = String(data.get('startTime')), endTime = String(data.get('endTime'))
    if (startTime >= endTime) {setError('Окончание должно быть позже начала');return}
    setBusy(true)
    setError('')
    try {
      await api('/schedules/extra', token, {method:'POST', body:JSON.stringify({
        type, date:day, startTime, endTime, subscriptionIds:selected.map(p=>p.id)
      })})
      saved()
    } catch (reason) { setError(errorText(reason)) }
    finally { setBusy(false) }
  }
  const clock = (h: number) => String(h).padStart(2,'0') + ':00'
  return <form onSubmit={submit}><fieldset disabled={busy} className="edit-fields">
    <label>Дата занятия<input type="date" required value={day} onChange={e=>{setDay(e.target.value); setIds([])}}/></label>
    <div className="pair"><label>Начало<input name="startTime" required type="time" defaultValue={clock(hour)}/></label>
    <label>Окончание<input name="endTime" required type="time" defaultValue={hour === 23 ? '23:59' : clock(hour+1)}/></label></div>
    <fieldset className="extra-roster"><legend>{individual ? 'Ученик и абонемент' : 'Ученики и абонементы'}</legend>
      {plans.status ? <p role="status">{plans.status}</p> : eligible.length === 0 ?
        <p>На эту дату нет подходящих абонементов со свободными занятиями.</p> :
        eligible.map(p => <label key={p.id}><input name="booking" type={individual ? 'radio' : 'checkbox'} checked={ids.includes(p.id)}
          disabled={!individual && selected.some(s => s.trainer?.id !== p.trainer?.id || (s.childId === p.childId && s.id !== p.id))}
          onChange={()=>toggle(p)}/><span><strong>{fullName(p.child)}</strong><small>{p.tariff.name} · №{p.id} · {fullName(p.trainer!)}
          {p.availableToBook !== null && ' · Можно запланировать: ' + p.availableToBook}</small></span></label>)}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <button className="primary" disabled={!selected.length || !!plans.status}>{busy ? 'Сохранение…' : 'Добавить в расписание'}</button>
  </fieldset></form>
}
export default function LessonDraft(props: Props) {
  const [type, setType] = useState<ExtraType|'GROUP'>('INDIVIDUAL')
  return <Modal title="Новое занятие" close={props.close}>
    <label>Вид занятия<select value={type} onChange={e=>setType(e.target.value as typeof type)}>
      <option value="INDIVIDUAL">Индивидуальное</option><option value="ONE_TIME">Разовое</option>
      {props.admin && <option value="GROUP">Постоянное групповое</option>}
    </select></label>
    {type === 'GROUP' ? <SlotForm token={props.token} date={props.date} hour={props.hour} saved={props.saved}/> :
      <ExtraForm key={type} {...props} type={type}/>}
  </Modal>
}
