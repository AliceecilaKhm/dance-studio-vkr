import StudioHeader from './StudioHeader'
import { useList, type Trainer } from './studio-data'
import type { CSSProperties } from 'react'
import {attendancePath, ownedLessons} from './lesson-access'
import LessonCard from './LessonCard'
import {Rooms,WeeklySettings} from './ScheduleTools'
import LessonDraft from './LessonDraft'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api } from './studio-api'

export type Entry = {
  scheduleId?: number | null; originalDate?: string | null; trainerId?: number
  roomId?: number | null
  roomName?: string | null
  key: string; date: string; title: string; trainer: string
  startTime: string; endTime: string; type: string; status: string
}

const pastels = ['#f1cfe5', '#d4eade', '#dbe5f4', '#f1dce0', '#efe4cc', '#dfd7f0']

function trainerColor(id: number | undefined, name: string) {
  if (id !== undefined && pastels[id - 1]) return pastels[id - 1]
  const seed = id ?? Array.from(name).reduce((hash, c) => (31 * hash + c.charCodeAt(0)) >>> 0, 0)
  return `hsl(${Math.round(seed * 137.508) % 360} 45% 85%)`
}

const dayNames = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

function addDays(date: Date, count: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + count)
  return next
}
function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-')
}
function minutes(time: string) {
  const [h,m] = time.split(':').map(Number)
  return h * 60 + m
}

// Connected overlapping intervals share the available width of one day.
function arrange(entries: Entry[]) {
  const result: {entry: Entry; lane: number; total: number}[] = []
  let cluster: {entry: Entry; lane: number}[] = []
  let ends: number[] = []
  function flush() {
    result.push(...cluster.map(item => ({...item, total: ends.length})))
    cluster = []
    ends = []
  }
  for (const entry of [...entries].sort((a,b) => a.startTime.localeCompare(b.startTime))) {
    const start = minutes(entry.startTime)
    if (ends.length && ends.every(end => end <= start)) flush()
    let lane = ends.findIndex(end => end <= start)
    if (lane === -1) lane = ends.length
    ends[lane] = minutes(entry.endTime)
    cluster.push({ entry, lane })
  }
  flush()
  return result
}

export default function Calendar({token,admin,viewerTrainerId}: {token: string; admin:boolean; viewerTrainerId:number|null}) {
  const [today, setToday] = useState(() => new Date())
  useEffect(() => {
    const midnight = addDays(today, 1)
    midnight.setHours(0, 0, 0, 0)
    const timer = window.setTimeout(() => setToday(new Date()), midnight.getTime() - Date.now())
    return () => window.clearTimeout(timer)
  }, [today])
  const [start, setStart] = useState(() => addDays(today, -((today.getDay()+6)%7)))
  const [data, setData] = useState<{week: string; entries: Entry[]; error?: string}>()
  const [revision, retry] = useState(0)
  useEffect(()=>{
    const next = data?.entries.filter(e=>e.type==='GROUP' && e.status==='PLANNED')
      .map(e=>Date.parse(e.date+'T'+e.endTime+':00+03:00')).sort((a,b)=>a-b)[0]
    if (!next) return
    const delay = Math.min(Math.max(1000,next-Date.now()+250),2147483647)
    const timer = window.setTimeout(()=>retry(v=>v+1),delay)
    return ()=>window.clearTimeout(timer)
  },[data])
  const [roomsOpen,setRoomsOpen]=useState(false)
  const [settings,setSettings]=useState(false)
  const [detail, setDetail] = useState<Entry | null>(null)
  const [draft,setDraft] = useState<{date:string;hour:number}|null>(null)
  const week = dateKey(start)
  useEffect(() => {
    const abort = new AbortController()
    api<Entry[]>('/schedules/week/'+week, token, {signal: abort.signal})
      .then(entries => { if (!abort.signal.aborted) setData({week, entries}) })
      .catch(e => { if (!abort.signal.aborted) setData({week, entries: [], error: e.message}) })
    return () => abort.abort()
  }, [week, token, revision])
  const [mine,setMine] = useState(false)
  const [access,setAccess] = useState<{source: typeof data; keys?: Set<string>; error?: string}>()
  useEffect(()=>{
    if (!mine || !data || data.week !== week || data.error) return
    const abort = new AbortController()
    ownedLessons(data.entries.filter(e=>e.trainerId == null && e.type !== 'INDIVIDUAL').map(e=>e.key), token, abort.signal)
      .then(keys=>{
        for (const entry of data.entries) {
          if (viewerTrainerId != null && entry.trainerId === viewerTrainerId) keys.add(entry.key)
        }
        if (!abort.signal.aborted) setAccess({source:data,keys})
      })
      .catch(e=>{if(!abort.signal.aborted){setAccess({source:data,error:e.message});abort.abort()}})
    return ()=>abort.abort()
  },[mine,data,week,token,viewerTrainerId])
  const matching = mine && access?.source === data ? access?.keys : undefined
  const current = data?.week === week ? data : undefined
  const allEntries = current?.entries ?? []
  const [students, setStudents] = useState<{source: typeof current; names: Map<string,string>}>()
  useEffect(() => {
    if (!current || current.error) return
    const lessons = current.entries.filter(entry => entry.type === 'INDIVIDUAL' &&
      (admin || (viewerTrainerId != null && entry.trainerId === viewerTrainerId)))
    if (!lessons.length) return
    const abort = new AbortController()
    const names = new Map<string,string>()
    let next = 0
    async function readStudents() {
      while (!abort.signal.aborted && next < lessons.length) {
        const {key} = lessons[next++]
        try {
          const roster = await api<{students: {lastName:string}[]}>(attendancePath(key), token, {signal:abort.signal})
          if (roster.students[0]) names.set(key, roster.students[0].lastName)
        } catch {
          // A roster can become unavailable if the assigned teacher changes.
        }
      }
    }
    void Promise.all(Array.from({length:Math.min(3,lessons.length)}, readStudents)).then(() => {
      if (!abort.signal.aborted) setStudents({source:current,names})
    })
    return () => abort.abort()
  }, [current,admin,viewerTrainerId,token])
  const studentNames = students?.source === current ? students?.names : undefined
  const [teacher, setTeacher] = useState('')
  const { items: trainers } = useList<Trainer>('/trainers', token)
  const roster = new Map(trainers.map(t => [t.firstName + ' ' + t.lastName, t]))
  const teacherNames = [...new Set([...allEntries.map(e => e.trainer), ...(teacher ? [teacher] : [])])].sort((a,b) => a.localeCompare(b,'ru'))
  const entries = teacher ? allEntries.filter(e => e.trainer === teacher) : allEntries
  const grid = useRef<HTMLDivElement>(null)
  const [legend,setLegend] = useState<string[]>([])
  useLayoutEffect(()=>{
    const node=grid.current
    if(!node)return
    const measure=()=>{
      const names=new Set<string>()
      node.querySelectorAll<HTMLButtonElement>('.event').forEach(button=>{
        const text=button.querySelector<HTMLElement>('.surname')
        if (!text) return
        const title = button.querySelector('b')!
        const time = button.querySelector('time')!
        const inner = button.clientHeight - 2 * parseFloat(getComputedStyle(button).paddingTop)
        const titleHeight = parseFloat(getComputedStyle(title).lineHeight)
        const timeHeight = parseFloat(getComputedStyle(time).lineHeight)
        const spare = inner - text.offsetHeight
        button.dataset.density = spare >= titleHeight + timeHeight + 2 ? 'full' : spare >= titleHeight + 1 ? 'title' : 'surname'
        const indexed = spare < -1
        button.dataset.indexed = String(indexed)
        if (indexed) names.add(button.dataset.trainer!)
      })
      const next=[...names].sort()
      setLegend(old=>old.length===next.length && old.every((name,i)=>name===next[i]) ? old : next)
    }
    measure()
    const observer=new ResizeObserver(measure)
    observer.observe(node)
    return ()=>observer.disconnect()
  },[current,teacher,trainers,studentNames])
  // Use the entire week so selecting a teacher does not shift the time axis.
  const occupied = new Set<number>()
  for (const entry of allEntries) {
    for (let hour = Math.floor(minutes(entry.startTime) / 60); hour * 60 < minutes(entry.endTime); hour++) {
      occupied.add(hour)
    }
  }
  const hours = [...occupied].sort((a, b) => a - b)
  const clock = (hour: number) => String(hour).padStart(2, '0') + ':00'
  const days = dayNames.map((_,i)=>addDays(start,i))
  const columnsByDay = days.map(d => arrange(entries.filter(e => e.date === dateKey(d))))
  const format = (d: Date) => d.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined})
  function move(n: number) { setDetail(null); setStart(addDays(start,n)) }
  return <section className="calendar-page">
    <StudioHeader compact title="Расписание" label="Календарь студии" />
    <div className="calendar-tools"><div className="week-nav">
      <button aria-label="Предыдущая неделя" onClick={()=>move(-7)}>‹</button>
      <strong>{format(start)} — {format(days[6])}</strong>
      <button aria-label="Следующая неделя" onClick={()=>move(7)}>›</button>
    </div>
    <div className="calendar-actions">
    <select aria-label="Преподаватель в расписании" value={teacher} onChange={event => {setTeacher(event.target.value); setMine(false)}}>
      <option value="">Все преподаватели</option>
      {teacherNames.map(name => <option key={name}>{name}</option>)}
    </select>
    {!admin && <button aria-pressed={mine} onClick={()=>{setTeacher('');setMine(!mine)}}>Мои занятия</button>}
    <button onClick={() => setDraft({date: days.some(day => dateKey(day) === dateKey(today)) ? dateKey(today) : week, hour: 9})}>Добавить занятие</button>
    {admin&&<button onClick={()=>setSettings(true)}>Изменить постоянное расписание</button>}{admin&&<button onClick={()=>setRoomsOpen(true)}>Залы студии</button>}</div>
    </div>
    {mine && current && !current.error && <small role="status">{matching ? (matching.size ? "" : "Нет доступных занятий. Проверьте с администратором привязку логина к карточке преподавателя и назначение на занятие.") : access?.source===current && access?.error ? access.error : "Проверяем занятия…"}</small>}
    {roomsOpen&&<Rooms token={token} close={()=>setRoomsOpen(false)}/>}
    {settings&&<WeeklySettings token={token} close={()=>setSettings(false)} changed={()=>retry(v=>v+1)}/>}
    {!current ? <p role="status">Загрузка расписания…</p> : current.error ?
      <p role="alert">{current.error} <button onClick={()=>retry(revision+1)}>Повторить</button></p> :
      <>
      {!entries.length && <p>{teacher ? 'У выбранного преподавателя на этой неделе нет занятий.' : 'На эту неделю занятий пока нет.'}</p>}
      {hours.length > 0 && <section style={{'--hour-count': hours.length} as CSSProperties} className="scroll-grid" aria-label="Расписание на неделю" tabIndex={0}>
        <div ref={grid} className="week-grid">
          <div className="corner">Время</div>
          {days.map((d,i)=><div className="day" key={i}>{dayNames[i]} <span aria-current={dateKey(d) === dateKey(today) ? 'date' : undefined}>{d.getDate()}</span></div>)}
          <div className="hours">{hours.map(hour => <div key={hour}>{clock(hour)}</div>)}</div>
          {days.map((d,i)=><div className="day-column" key={dateKey(d)}>
            {hours.map(hour => {
              return <button className="slot" key={hour}
                aria-label={`Новое занятие, ${dateKey(d)}, ${hour}:00`}
                onClick={()=>setDraft({date:dateKey(d),hour})}/>
            })}
            {columnsByDay[i].map(({entry,lane,total})=>{
              const trainer = roster.get(entry.trainer)?.lastName ?? entry.trainer.replace(/^\S+\s+/,'')
              const caption = [trainer, studentNames?.get(entry.key), entry.roomName].filter(Boolean).join(' · ')
              const description = [entry.title, entry.startTime+'–'+entry.endTime, caption].join(', ')
              return <button key={entry.key} data-trainer={entry.trainer} className={'event '+entry.type.toLowerCase()+(matching&&!matching.has(entry.key)?' muted':'')+(entry.status==='CANCELLED'?' cancelled':'')}
                title={description}
                aria-label={description}
                data-show-details={Boolean(studentNames?.has(entry.key) || entry.roomName)}
                onClick={()=>setDetail(entry)} style={{
                  '--trainer-color': trainerColor(roster.get(entry.trainer)?.id, entry.trainer),
                  top: 100 * (hours.indexOf(Math.floor(minutes(entry.startTime) / 60)) + minutes(entry.startTime) % 60 / 60) / hours.length + '%',
                  height:'calc('+100*(minutes(entry.endTime)-minutes(entry.startTime))/(60*hours.length)+'% - 2px)',
                  left:`calc(${100*lane/total}% + 2px)`, width:`calc(${100/total}% - 4px)`
                } as CSSProperties}><time>{entry.startTime}–{entry.endTime}</time><b>{entry.title}</b><span className="surname">{caption}</span>{legend.includes(entry.trainer) && <em>{legend.indexOf(entry.trainer)+1}</em>}
                {entry.status==='CANCELLED' && <span>Отменено</span>}
              </button>})}
          </div>)}
          <div className="end-hour">{clock(hours[hours.length - 1] + 1)}</div>
        </div>
      </section>}
      {hours.length > 0 && legend.length>0 && <div className="trainer-key" aria-label="Преподаватели коротких занятий">{legend.map((name,i)=><span key={name}><b>{i+1}</b> {name}</span>)}</div>}
      </>}
    {draft && <LessonDraft saved={()=>{setDraft(null);retry(v=>v+1)}} {...draft} token={token} admin={admin} close={()=>setDraft(null)}/>}
    {detail && <LessonCard viewerTrainerId={viewerTrainerId} entry={detail} token={token} admin={admin} close={()=>setDetail(null)} changed={()=>retry(v=>v+1)}/>}
  </section>
}
