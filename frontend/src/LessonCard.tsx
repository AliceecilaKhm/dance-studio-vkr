import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { Entry } from './Calendar'
import { ExtraForm } from './LessonDraft'
import { attendancePath } from './lesson-access'
import { api, ApiError } from './studio-api'
import { fullName, useList } from './studio-data'
import type { Person, Trainer } from './studio-data'
import Editor, { Modal } from './Editor'
import { slotLabel, weekdays, roomField } from './schedule-data'
import type { Slot, Room } from './schedule-data'
type Mark = {
  childId: number
  isPresent: boolean | null
  absenceReason: string | null
}
type Row = Omit<Person, 'id'> & Mark
type Card = {
  roomId: number | null
  roomName: string | null
  lessonId: number | null
  trainerId: number
  lessonDate: string
  status: string
  startTime: string
  endTime: string
}
function ExtraLessonEditor({entry,token,saved}:{entry:Entry;token:string;saved:()=>void}) {
  const id = Number(entry.key.slice(7))
  const roster = useList<number>('/schedules/extra/' + id + '/participants',token)
  if (roster.status) return <p role="status">{roster.status}</p>
  return <ExtraForm type={entry.type === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'ONE_TIME'} date={entry.date} hour={Number(entry.startTime.slice(0,2))}
    existing={{id,roomId:entry.roomId,trainerId:entry.trainerId!,ids:roster.items,startTime:entry.startTime,endTime:entry.endTime}} token={token} saved={saved}/>
}
function MarkRow({
  row,
  path,
  token,
  changed,
}: {
  row: Row
  path: string
  token: string
  changed: (mark: Mark) => void
}) {
  const [pending, setPending] = useState<boolean | null>(null)
  const [error,setError] = useState('')
  const name=[row.lastName,row.firstName,row.middleName].filter(Boolean).join(' ')
  async function markPresent(present: boolean) {
    setPending(present)
    setError('')
    try {
      const result = await api<Mark>(path + '/' + row.childId, token, {
        method: 'PUT',
        body: JSON.stringify({isPresent:present,absenceReason:present?null:row.absenceReason}),
      })
      changed(result)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сохранить отметку.')
    } finally {setPending(null)}
  }
  return <div className="attendance-row">
    <label><span>{name}</span><input type="checkbox" checked={pending ?? (row.isPresent===true)}
      ref={node=>{if(node)node.indeterminate=pending===null && row.isPresent===null}}
      disabled={pending!==null} onChange={event=>void markPresent(event.target.checked)}/></label>
    {error && <p role="alert">{error}</p>}
  </div>
}
const statuses = [
  { value: 'PLANNED', label: 'Запланировано' },
  { value: 'COMPLETED', label: 'Проведено' },
  { value: 'CANCELLED', label: 'Отменено' },
]
export default function LessonCard({
  entry,
  viewerTrainerId,
  admin,
  token,
  close,
  changed,
}: {
  entry: Entry
  viewerTrainerId: number | null
  admin: boolean
  token: string
  close: () => void
  changed: () => void
}) {
  const isSaved = entry.key.startsWith('lesson-'),
    lessonId = isSaved ? Number(entry.key.slice(7)) : null
  const [slotKey, setSlotKey] = useState(isSaved ? (entry.scheduleId && entry.originalDate ? entry.scheduleId + '/' + entry.originalDate : '') : entry.key),
    [card, setCard] = useState<Card | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null),
    [error, setError] = useState(''),
    [edit, setEdit] = useState(false),
    [lookup, setLookup] = useState(false)
  const [attendance,setAttendance] = useState(false)
  const [denied,setDenied] = useState(false)
  const [loadError,setLoadError] = useState('')
  const [attempt,setAttempt] = useState(0)
  const rooms = useList<Room>('/rooms', token)
  const slots = useList<Slot>('/schedules', token),
    trainers = useList<Trainer>('/trainers', token)
  const [slotId, date] = slotKey.split('/')
  const occurrence = '/schedules/' + slotId + '/occurrences/' + date
  const extra = entry.type === 'INDIVIDUAL' || entry.type === 'ONE_TIME'
  const path = attendancePath(entry.key)
  const individual = entry.type === 'INDIVIDUAL'
  const assignedTrainer = card?.trainerId ?? entry.trainerId
  const canEdit = !denied && (admin || (assignedTrainer != null
    ? assignedTrainer === viewerTrainerId : !individual && rows !== null))
  const shouldLoadRoster = individual ? admin || (viewerTrainerId != null && viewerTrainerId === assignedTrainer) : attendance || (!admin && assignedTrainer == null)
  const [status, setStatus] = useState(entry.status)
  const [savingStatus, setSavingStatus] = useState(false)
  const statusPath = extra ? '/schedules/extra/' + lessonId : slotKey ? occurrence : null
  async function changeStatus(next: string) {
    if (!canEdit || !statusPath || savingStatus || next === status) return
    setSavingStatus(true)
    setError('')
    try {
      const updated = await api<{status: string}>(statusPath, token, {
        method: 'PATCH', body: JSON.stringify({status: next}),
      })
      setStatus(updated.status)
      changed()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сохранить статус')
    } finally { setSavingStatus(false) }
  }
  useEffect(() => {
    const abort = new AbortController()
    if (!shouldLoadRoster) return
    api<{ students: Row[] }>(path, token, { signal: abort.signal })
      .then((r) => {
        if (!abort.signal.aborted) {setRows(r.students);setLoadError('');setDenied(false)}
      })
      .catch((e) => {
        if (!abort.signal.aborted) {if(e instanceof ApiError && e.status===403)setDenied(true);else setLoadError(e.message)}
      })
    return () => abort.abort()
  }, [path, token, shouldLoadRoster, attempt])
  useEffect(() => {
    if (!slotKey) return
    const abort = new AbortController()
    api<Card>(occurrence, token, { signal: abort.signal })
      .then((c) => {
        if (!abort.signal.aborted) { setCard(c); setStatus(c.status) }
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message)
      })
    return () => abort.abort()
  }, [slotKey, occurrence, token])
  const [finding, setFinding] = useState(false)
  async function toggleEdit() {
    if (card) {
      setEdit(!edit)
      return
    }
    if (lookup) {
      setLookup(false)
      return
    }
    if (!isSaved) return
    setFinding(true)
    setError('')
    try {
      const weekday = weekdays[new Date(entry.date + 'T12:00:00').getDay()]
      const candidates = slots.items.filter(
        (s) => s.weekday === weekday && s.group.name === entry.title,
      )
      for (const slot of candidates) {
        const url = '/schedules/' + slot.id + '/occurrences/' + entry.date
        const candidate = await api<Card>(url, token)
        if (candidate.lessonId === lessonId) {
          setSlotKey(slot.id + '/' + entry.date)
          setCard(candidate)
          setEdit(true)
          return
        }
      }
      setLookup(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка поиска')
      setLookup(true)
    } finally {
      setFinding(false)
    }
  }
  async function identify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const id = f.get('id'),
      original = f.get('date')
    setError('')
    try {
      const c = await api<Card>(
        '/schedules/' + id + '/occurrences/' + original,
        token,
      )
      if (c.lessonId !== lessonId)
        throw new Error(
          'В этой строке на выбранную исходную дату другое занятие.',
        )
      setCard(c)
      setSlotKey(id + '/' + original)
      setLookup(false)
      setEdit(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка')
    }
  }
  return (
    <Modal title={entry.title} close={close}>
      <p>
        {entry.date.split('-').reverse().join('.')} · {entry.startTime}–
        {entry.endTime}
      </p>
      <p>{entry.trainer}</p>
      <p>Зал: {(card ? card.roomName : entry.roomName) ?? 'не назначен'}</p>
      {individual && canEdit && <p>Ученик: {rows?.length
        ? [rows[0].lastName, rows[0].firstName, rows[0].middleName].filter(Boolean).join(' ')
        : rows ? 'не назначен' : loadError ? 'не удалось загрузить' : 'загрузка…'}</p>}
      <div className="tabs lesson-actions" aria-label="Действия с занятием">
        <label>Статус занятия
          <select value={status} disabled={!canEdit || !statusPath || savingStatus || (!extra && !card)}
            onChange={event => void changeStatus(event.target.value)}>
            {statuses.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        {!individual && canEdit && <button aria-pressed={attendance}
          onClick={()=>{setAttendance(!attendance);setEdit(false);setLookup(false)}}>Посещаемость</button>}
      </div>
      {denied && <p>Сервер не открыл журнал. Попросите администратора проверить привязку вашего логина к карточке преподавателя и назначение на это занятие с учётом замены.</p>}
      {loadError && <p role="alert">{loadError} <button onClick={()=>setAttempt(a=>a+1)}>Повторить</button></p>}
      {!attendance && canEdit && extra && <>
        <button onClick={()=>setEdit(!edit)}>{edit ? 'Отменить редактирование' : 'Изменить'}</button>
        {edit && status === 'PLANNED' ?
          <ExtraLessonEditor entry={entry} token={token} saved={()=>{changed();close()}}/> : edit && (rooms.status || <Editor path={'/schedules/extra/' + lessonId} token={token} method="PATCH" unchanged={close}
          saved={()=>{changed();close()}} fields={[
            roomField(rooms.items, entry.roomId),
            {name:'lessonDate',label:'Дата проведения',type:'date',value:entry.date},
            {name:'startTime',label:'Начало',type:'time',value:entry.startTime},
            {name:'endTime',label:'Окончание',type:'time',value:entry.endTime},
          ]}/>)}
      </>}
      {!attendance && canEdit && entry.type === 'GROUP' && (
        <button disabled={finding || (!isSaved && !card)} onClick={toggleEdit}>
          {edit ? 'Отменить редактирование' : 'Изменить'}
        </button>
      )}
      {!attendance && lookup && (
        <form onSubmit={identify}>
          <p>
            Для сохранённого занятия выбери строку расписания и дату до
            переноса.
          </p>
          <label>
            Строка расписания
            <select required name="id" defaultValue="">
              <option value="">Выбрать</option>
              {slots.items.map((s) => (
                <option key={s.id} value={s.id}>
                  {slotLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Исходная дата
            <input required type="date" min="1900-01-01" max="9999-12-31" name="date" defaultValue={entry.date} />
          </label>
          <button>Открыть</button>
        </form>
      )}
      {!attendance && edit && card ? (rooms.status ||
        <Editor
          path={occurrence}
          method="PATCH"
          unchanged={close}
          token={token}
          saved={() => {
            changed()
            close()
          }}
          fields={[
            roomField(rooms.items, card.roomId),
            {
              name: 'lessonDate',
              label: 'Дата проведения',
              type: 'date',
              value: card.lessonDate,
            },
            {
              name: 'startTime',
              label: 'Начало',
              type: 'time',
              value: card.startTime,
            },
            {
              name: 'endTime',
              label: 'Окончание',
              type: 'time',
              value: card.endTime,
            },
            {
              name: 'trainerId',
              label: 'Фактический преподаватель',
              numeric: true,
              value: card.trainerId,
              options: trainers.items.map((t) => ({
                value: t.id,
                label: fullName(t),
              })),
            },
          ]}
        />
      ) : attendance && !individual && !denied && (
        <>
          <p>Галочка — присутствовал. Черта — ещё не отмечен.</p>
          {rows === null ? (
            !loadError && <p>Загрузка…</p>
          ) : !rows.length ? (
            <p>Нет учеников для отметки.</p>
          ) : (
            rows.map((row) => (
              <MarkRow
                key={row.childId}
                row={row}
                token={token}
                path={path}
                changed={(mark) => {
                  setRows(
                    (current) =>
                      current?.map((r) =>
                        r.childId === mark.childId ? { ...r, ...mark } : r,
                      ) ?? null,
                  )
                  changed()
                }}
              />
            ))
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  )
}
