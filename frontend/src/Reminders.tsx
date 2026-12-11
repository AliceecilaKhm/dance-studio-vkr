import { useRef, useEffect, useState, type FormEvent } from 'react'
import { api } from './studio-api'
import { listReminders, type Reminder } from './studio-local'

import { DebtList } from './SubscriptionList'

import { Birthdays, TeacherSchedule, TeacherDebts } from './ReminderPanels'

function createTask(task: Reminder, token: string) {
  const { id, title, due, done, created } = task
  return api('/me/tasks', token, {method:'POST', body:JSON.stringify({id,title,due,done,created})})
}

export default function Reminders({ accountId, token, admin, trainerId }: { accountId: number; token: string; admin: boolean; trainerId: number | null }) {
  const [tasks, setTasks] = useState<Reminder[]>([])
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [editing, setEditing] = useState<Reminder|null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDue, setEditDue] = useState('')
  const titleField = useRef<HTMLInputElement>(null)
  function startEdit(task: Reminder) {
    setEditing(task)
    setEditTitle(task.title)
    setEditDue(task.due)
    titleField.current?.focus()
  }
  async function changeTask(task: Reminder, remove: boolean) {
    if (busy || (remove && !window.confirm('Удалить задачу «' + task.title + '»?'))) return
    setBusy(true)
    setError('')
    try {
      const fields = {title:editTitle.trim(),due:editDue}
      await api('/me/tasks/' + task.id,token,remove ? {method:'DELETE'} : {method:'PUT',body:JSON.stringify(fields)})
      setTasks(rows=>remove ? rows.filter(row=>row.id!==task.id) : rows.map(row=>row.id===task.id ? {...row,...fields} : row))
      if (editing?.id === task.id) setEditing(null)
    } catch (reason) {setError(reason instanceof Error ? reason.message : 'Не удалось изменить задачу')}
    finally {setBusy(false)}
  }
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    async function load() {
      try {
        let items = await api<Reminder[]>('/me/tasks', token)
        if (!active) return
        setTasks(items)
        let local: Reminder[]
        try { local = await listReminders(accountId) }
        catch {
          if (active) { setReady(true); setError('Задачи из БД загружены. Браузер не разрешил прочитать старые задачи для переноса.') }
          return
        }
        const known = new Set(items.map(task => task.id))
        const missing = local.filter(task => !known.has(task.id))
        for (const task of missing) {
          if (!active) return
          await createTask(task, token)
        }
        if (missing.length) items = await api<Reminder[]>('/me/tasks', token)
        if (active) { setTasks(items); setReady(true); setError('') }
      } catch { if (active) setError('Не удалось загрузить или перенести задачи. Сохранённые в браузере задачи доступны для повторного переноса.') }
    }
    setReady(false)
    setTasks([])
    void load()
    return () => { active = false }
  }, [accountId, token, retry])

  async function persist(task: Reminder, isNew: boolean) {
    setBusy(true)
    setError('')
    try {
      if (isNew) await createTask(task, token)
      else await api('/me/tasks/' + task.id, token, {method:'PATCH', body:JSON.stringify({done:task.done})})
      setTasks(previous => [...previous.filter(item => item.id !== task.id), task])
      if (isNew) { setTitle(''); setDue('') }
    } catch { setError('Не удалось сохранить задачу на сервере. Попробуйте ещё раз.') }
    finally { setBusy(false) }
  }
  function add(event: FormEvent) {
    event.preventDefault()
    if (editing) { if (editTitle.trim()) void changeTask(editing,false); return }
    if (busy || !title.trim()) return
    void persist({accountId, id: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'), title: title.trim(), due, done: false, created: Date.now()}, true)
  }
  const sorted = [...tasks].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || b.created - a.created)
  const open = sorted.filter(item => !item.done)
  const completed = sorted.filter(item => item.done)
  function taskList(items: Reminder[]) {
    return <ul className="task-list">{items.map(task =>
      <li key={task.id}>
        <label>
          <input type="checkbox" checked={task.done} disabled={busy} onChange={e => void persist({...task, done: e.target.checked}, false)} />
          <span>{task.title}</span>
        </label>
        {task.due && <time dateTime={task.due}>{task.due.split('-').reverse().join('.')}</time>}
        <button disabled={busy} onClick={()=>startEdit(task)}>Изменить</button>
        <button disabled={busy} onClick={()=>changeTask(task,true)}>Удалить</button>
      </li>
    )}</ul>
  }
  return <div className="reminder-page">
    <div className="reminder-column"><section className="reminder-debts"><h2>Неоплаченные занятия</h2>
      {admin ? <DebtList token={token} /> : <TeacherDebts token={token} />}
    </section>
    {trainerId != null && <TeacherSchedule token={token} accountId={accountId} trainerId={trainerId} />}
    </div><div className="reminder-column"><section className="reminder-tasks">
      <h2>Мои задачи</h2>
      <p className="local-note">Задачи доступны под вашим логином на всех устройствах.</p>
      <form className="task-compose" onSubmit={add}>
        <label>{editing ? 'Изменить задачу' : 'Задача'}<input ref={titleField} value={editing ? editTitle : title} required disabled={busy} placeholder="Написать родителям ученика" onChange={e => (editing ? setEditTitle : setTitle)(e.target.value)} /></label>
        <label>Срок, если нужен<input type="date" min="1900-01-01" max="9999-12-31" value={editing ? editDue : due} disabled={busy} onChange={e => (editing ? setEditDue : setDue)(e.target.value)} /></label>
        <button className="primary" disabled={!ready || busy || !(editing ? editTitle : title).trim()}>{editing ? 'Сохранить изменения' : 'Добавить задачу'}</button>
        {editing && <button type="button" disabled={busy} onClick={()=>setEditing(null)}>Отмена</button>}
      </form>
      {error && <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>Повторить загрузку</button></p>}
      {ready && (open.length ? taskList(open) : <p>Открытых задач пока нет.</p>)}
      {completed.length > 0 && <details className="completed-tasks"><summary>Выполненные · {completed.length}</summary>{taskList(completed)}</details>}
    </section>
    {admin && <Birthdays token={token} accountId={accountId} />}
    </div>
  </div>
}
