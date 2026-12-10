import { useState, useEffect } from 'react'
import { currency, dateLabel, studioDate, type Plan } from './billing-data'
import { fullName, useList, type Person, type Student, type Trainer } from './studio-data'
import { attendancePath } from './lesson-access'
import { api } from './studio-api'
import type { Entry } from './Calendar'

function LocalField({storageKey, label, date = false, changed}: {
  storageKey: string; label: string; date?: boolean; changed?: () => void
}) {
  const [value,setValue] = useState(() => localStorage.getItem(storageKey) ?? '')
  const [error,setError] = useState('')
  function update(value: string) {
    setValue(value)
    try { localStorage.setItem(storageKey,value); setError(''); changed?.() }
    catch { setError('Браузер не смог сохранить запись.') }
  }
  return <label>{label}{date
    ? <input type="date" value={value} onChange={e=>update(e.target.value)} />
    : <textarea value={value} onChange={e=>update(e.target.value)} />}
    {error && <span role="alert">{error}</span>}
  </label>
}

function TodayLesson({entry, token, accountId}: {entry: Entry; token: string; accountId: number}) {
  const [people,setPeople] = useState('Загрузка состава…')
  useEffect(() => {
    const abort = new AbortController()
    api<{students: Person[]}>(attendancePath(entry.key),token,{signal:abort.signal})
      .then(data => {if (!abort.signal.aborted) setPeople(data.students.map(fullName).join(', ') || 'Нет записанных учеников')})
      .catch(() => {if (!abort.signal.aborted) setPeople('Не удалось загрузить состав')})
    return () => abort.abort()
  },[entry.key,token])
  const occurrence = entry.scheduleId && entry.originalDate ? entry.scheduleId + '/' + entry.originalDate : entry.key
  return <li><strong>{entry.startTime}–{entry.endTime} · {entry.title}</strong>
    <p>{entry.roomName} · {people}</p>
    <LocalField storageKey={'studio.lessonNote.'+accountId+'.'+occurrence} label="План урока" />
  </li>
}

export function TeacherSchedule({token, accountId, trainerId}: {token:string; accountId:number; trainerId:number|null}) {
  const today = studioDate()
  const week = useList<Entry>('/schedules/week/'+today,token)
  const lessons = week.items.filter(e=>e.date===today && e.trainerId===trainerId && e.status!=='CANCELLED')
    .sort((a,b)=>a.startTime.localeCompare(b.startTime))
  return <section><h2>Занятия сегодня · {dateLabel(today)}</h2>
    <small>Планы уроков сохраняются в этом браузере.</small>
    {week.status || (!lessons.length ? <p>На сегодня занятий нет.</p> :
      <ul className="bill-history">{lessons.map(e=><TodayLesson key={e.key} entry={e} token={token} accountId={accountId}/>)}</ul>)}
  </section>
}

export function TeacherDebts({token}: {token:string}) {
  const plans = useList<Plan>('/subscriptions',token)
  const debts = plans.items.filter(p=>Number(p.balance)>0)
  return <>{plans.status || (!debts.length ? <p>Неоплаченных абонементов нет.</p> :
    <ul className="bill-history">{debts.map(p=><li key={p.id}><strong>{fullName(p.child)} · {currency(p.balance!)}</strong>
      <small>{p.tariff.name} · №{p.id}</small></li>)}</ul>)}</>
}

export function Birthdays({token,accountId}: {token:string;accountId:number}) {
  const children = useList<Student>('/children',token)
  const trainers = useList<Trainer>('/trainers',token)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')
  const today = new Date(studioDate()+'T00:00:00Z')
  const key = (id:number) => 'studio.staffBirthday.'+accountId+'.'+id
  const localDates = trainers.items.flatMap(trainer => {
    const birthDate = localStorage.getItem(key(trainer.id))
    return !trainer.birthDate && birthDate ? [{ trainer, birthDate }] : []
  })
  async function importDates() {
    setImporting(true)
    setImportError('')
    try {
      for (const {trainer, birthDate} of localDates) {
        await api('/trainers/'+trainer.id, token, {method: 'PATCH', body: JSON.stringify({birthDate})})
        localStorage.removeItem(key(trainer.id))
      }
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Не удалось перенести даты')
    } finally {
      trainers.refresh()
      setImporting(false)
    }
  }
  const people = [
    ...children.items.filter(p=>p.status==='ACTIVE').map(p=>({name:fullName(p), birth:p.birthDate,role:'Ученик',id:p.id})),
    ...trainers.items.map(p=>({name:fullName(p),birth:p.birthDate,role:'Преподаватель',id:p.id})),
  ]
  const upcoming = people.flatMap(p=>{
    if (!p.birth) return []
    const md = p.birth.slice(5,10)
    let next = new Date(today.getUTCFullYear()+'-'+md+'T00:00:00Z')
    if (+next < +today) next = new Date((today.getUTCFullYear()+1)+'-'+md+'T00:00:00Z')
    return +next < +today + 30*86400000 ? [{...p,next}] : []
  }).sort((a,b)=>+a.next - +b.next || a.name.localeCompare(b.name,'ru'))
  return <section><h2>Дни рождения на ближайшие 30 дней</h2>
    {children.status || trainers.status || (upcoming.length ? <ul className="bill-history">{upcoming.map(p=>
      <li key={p.role+p.id}><strong>{dateLabel(p.next.toISOString())} · {p.name}</strong><small>{p.role}</small></li>)}</ul> : <p>В ближайшие 30 дней дней рождения нет.</p>)}
    {!!localDates.length && <button disabled={importing} onClick={importDates}>Перенести даты из этого браузера в карточки ({localDates.length})</button>}
    {importError && <p role="alert">{importError}</p>}
  </section>
}
