import {api, ApiError} from './studio-api'
import {Accounts} from './DirectoryForms'
import Ferme from './Ferme'
import StudioHeader from './StudioHeader'
import Groups, { Students, Trainers } from './Groups'
import Billing from './Billing'
import Reminders from './Reminders'
import Calendar from './Calendar'
import Registration from './Registration'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { loadProfile, signIn } from './auth'
import type { StudioUser } from './auth'
import './App.css'

const sections = ['Расписание','Группы','Ученики','Преподаватели','Тарифы и абонементы','Напоминания'] as const
const tokenKey = 'dance-studio.token'

function errorMessage(error: unknown) {
  if (error instanceof TypeError) return 'Нет связи с сервером. Попробуй ещё раз.'
  return error instanceof Error ? error.message : 'Не удалось выполнить вход.'
}

export default function App() {
  const [section,setSection] = useState<typeof sections[number]>('Расписание')
  const [staffView,setStaffView] = useState<'list'|'accounts'|'register'>('list')
  const [expanded,setExpanded] = useState(false)
  const [light,setLight] = useState(() => localStorage.getItem('studio.theme') === 'light')
  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark'
    localStorage.setItem('studio.theme', light ? 'light' : 'dark')
  }, [light])
  const themeSwitch = <button aria-pressed={light} title="Светлая тема" onClick={()=>setLight(!light)}><i aria-hidden="true">{light?'☼':'☾'}</i><span>Светлая тема</span></button>
  const [attempt, retry] = useState(0)
  const [user, setUser] = useState<StudioUser | null>(null)
  const [busy, setBusy] = useState(() => Boolean(sessionStorage.getItem(tokenKey)))
  const [error, setError] = useState('')

  useEffect(() => {
    const token = sessionStorage.getItem(tokenKey)
    if (!token) return
    setBusy(true)
    let active = true
    api<StudioUser>('/auth/me', token)
      .then(profile => { if (active) setUser(profile) })
      .catch(reason => {
        if (active) {
          if (reason instanceof ApiError && reason.status === 401) sessionStorage.removeItem(tokenKey)
          setError(errorMessage(reason))
        }
      })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [attempt])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const login = String(form.get('login')).trim()
    const password = String(form.get('password'))
    setBusy(true)
    setError('')
    try {
      const token = await signIn(login, password)
      const profile = await loadProfile(token)
      sessionStorage.setItem(tokenKey, token)
      setUser(profile)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  function signOut() {
    sessionStorage.removeItem(tokenKey)
    setStaffView('list')
    setExpanded(false)
    setSection('Расписание')
    setUser(null)
    setError('')
  }

  if (user) {
    const token = sessionStorage.getItem(tokenKey)!
    return <main className="dashboard" onInvalidCapture={event=>{
      const input = event.target
      if (!(input instanceof HTMLInputElement)) return
      const v=input.validity
      if (v.valueMissing) input.setCustomValidity('Заполните это поле.')
      else if (v.typeMismatch && input.type==='email') input.setCustomValidity('Введите электронную почту, например name@example.ru.')
      else if (v.patternMismatch) input.setCustomValidity(input.title || (input.type==='password'?'Пароль должен содержать хотя бы одну цифру.':'Проверьте формат значения.'))
    }} onInputCapture={event=>{if(event.target instanceof HTMLInputElement) event.target.setCustomValidity('')}}>
      <aside className="rail" data-open={expanded}
        onPointerEnter={e=>{if(e.pointerType==='mouse')setExpanded(true)}}
        onPointerLeave={e=>{if(e.pointerType==='mouse'&&!e.currentTarget.querySelector(':focus-visible'))setExpanded(false)}}
        onFocus={e=>{if(e.target.matches(':focus-visible'))setExpanded(true)}}
        onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setExpanded(false)}}
        onKeyDown={e=>{if(e.key==='Escape')setExpanded(false)}}>
        <button className="studio-mark" aria-label="Меню студии" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}><i>✷</i><span>Звезда</span></button>
        <nav aria-label="Меню студии">{sections.map((name,i)=>
          <button key={name} title={name} aria-current={name===section?'page':undefined} onClick={()=>{setSection(name);setStaffView('list');setExpanded(false)}}><i aria-hidden="true">{['▦','◉','◇','◎','₽','☑'][i]}</i><span>{name}</span></button>)}</nav>
        <footer><small>{user.login} · {user.role==='ADMIN'?'Администратор':'Преподаватель'}</small>{themeSwitch}
          <button title="Выйти" onClick={signOut}><i aria-hidden="true">↪</i><span>Выйти</span></button></footer></aside>
      <section className="content" key={section}>
        {(section === 'Тарифы и абонементы' || section === 'Группы' || section === 'Ученики' || section === 'Преподаватели' || section === 'Напоминания') &&
          <StudioHeader title={section} label={section === 'Группы' ? 'Состав и занятия' : 'Танцевальная студия'} />}
        {section==='Расписание' && <Calendar viewerTrainerId={user.trainerId} token={token} admin={user.role==='ADMIN'}/>}
        {section==='Группы' && <Groups accountId={user.id} admin={user.role==='ADMIN'} token={token}/>}
        {section==='Ученики' && <Students admin={user.role==='ADMIN'} token={token}/>}
        {section==='Тарифы и абонементы' && <Billing token={token} user={user} />}
        {section==='Напоминания' && <Reminders admin={user.role === 'ADMIN'} trainerId={user.trainerId} token={token} accountId={user.id} />}
        {section==='Преподаватели' && <>
          {user.role==='ADMIN' && <nav className="tabs" aria-label="Управление преподавателями">
            <button aria-pressed={staffView==='list'} onClick={()=>setStaffView('list')}>Карточки</button>
            <button aria-pressed={staffView==='accounts'} onClick={()=>setStaffView('accounts')}>Учётные записи</button>
            <button aria-pressed={staffView==='register'} onClick={()=>setStaffView('register')}>Добавить пользователя</button>
          </nav>}
          {staffView==='list' ? <Trainers admin={user.role==='ADMIN'} token={token}/> : user.role==='ADMIN' &&
            (staffView==='register' ? <Registration canCreateAdmin={user.login==='studio_admin' || user.trainerId===null} accountId={user.id} token={token} back={()=>setStaffView('list')}/> : <Accounts token={token} viewerId={user.id}/>)}
        </>}
      </section></main>
  }
  return <main className="auth-shell"><div className="auth-art"><Ferme/></div>
    <section className="auth-panel">{themeSwitch}<p className="brand">Танцевальная студия «Звезда»</p><h1>Вход в студию</h1>
      {sessionStorage.getItem(tokenKey) ? <section aria-busy={busy}>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} onClick={() => retry(n=>n+1)}>{busy ? 'Проверяем…' : 'Повторить'}</button>
        <button disabled={busy} onClick={signOut}>Сменить пользователя</button>
      </section> : <form onSubmit={handleSubmit} aria-busy={busy}>
        <label>Логин<input name="login" autoComplete="username" required /></label>
        <label>Пароль<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Проверяем…' : 'Войти'}</button>
      </form>}</section></main>
}
