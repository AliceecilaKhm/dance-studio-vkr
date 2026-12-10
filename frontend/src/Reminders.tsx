import { useEffect, useState, type FormEvent } from 'react'
import { listReminders, saveReminder, type Reminder } from './studio-local'

import { DebtList } from './SubscriptionList'

import { Birthdays, TeacherSchedule, TeacherDebts } from './ReminderPanels'

export default function Reminders({ accountId, token, admin, trainerId }: { accountId: number; token: string; admin: boolean; trainerId: number | null }) {
  const [tasks, setTasks] = useState<Reminder[]>([])
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    function load() {
      listReminders(accountId).then(items => {
        if (active) { setTasks(items); setReady(true); setError('') }
      }).catch(() => { if (active) setError('Не удалось загрузить задачи.') })
    }
    load()
    window.addEventListener('focus', load)
    return () => { active = false; window.removeEventListener('focus', load) }
  }, [accountId, retry])

  async function persist(task: Reminder, isNew: boolean) {
    setBusy(true)
    setError('')
    try {
      await saveReminder(task)
      setTasks(previous => [...previous.filter(item => item.id !== task.id), task])
      if (isNew) { setTitle(''); setDue('') }
    } catch { setError('Не удалось сохранить задачу в браузере. Попробуйте ещё раз.') }
    finally { setBusy(false) }
  }
  function add(event: FormEvent) {
    event.preventDefault()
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
      </li>
    )}</ul>
  }
  return <div className="reminder-page">
    {admin ? <Birthdays token={token} accountId={accountId} /> : <TeacherSchedule token={token} accountId={accountId} trainerId={trainerId} />}
    <section className="reminder-tasks">
      <h2>Мои задачи</h2>
      <p className="local-note">Сохраняются под вашим логином в этом браузере.</p>
      <form className="task-compose" onSubmit={add}>
        <label>Задача<input value={title} required disabled={busy} placeholder="Написать родителям ученика" onChange={e => setTitle(e.target.value)} /></label>
        <label>Срок, если нужен<input type="date" value={due} disabled={busy} onChange={e => setDue(e.target.value)} /></label>
        <button className="primary" disabled={!ready || busy || !title.trim()}>Добавить задачу</button>
      </form>
      {error && <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>Повторить загрузку</button></p>}
      {ready && (open.length ? taskList(open) : <p>Открытых задач пока нет.</p>)}
      {completed.length > 0 && <details className="completed-tasks"><summary>Выполненные · {completed.length}</summary>{taskList(completed)}</details>}
    </section>
    <section className="reminder-debts"><h2>Неоплаченные занятия</h2>
      {admin ? <DebtList token={token} /> : <TeacherDebts token={token} />}
    </section>
  </div>
}
