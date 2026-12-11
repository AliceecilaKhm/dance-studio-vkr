import { nameHint, personPattern, phoneHint, phonePattern, todayInStudio } from './form-limits'
import { useState, type FormEvent } from 'react'
import { api, ApiError } from './studio-api'
import { fullName, useList, type Trainer } from './studio-data'

type Account = { id: number; trainerId: number | null }
type Progress = { userId: number; login: string; trainerId?: number; checkCards?: boolean }

export default function Registration({ canCreateAdmin, accountId, token, back }: {
  canCreateAdmin:boolean; accountId: number; token: string; back: () => void
}) {
  const storageKey = 'studio.teacherRegistration.' + accountId
  const [progress, setProgress] = useState<Progress | null>(() => {
    const raw = sessionStorage.getItem(storageKey)
    return raw ? JSON.parse(raw) : null
  })
  const [linkExisting, setLinkExisting] = useState(Boolean(progress?.checkCards))
  const [kind, setKind] = useState('TRAINER')
  const admin = kind === 'ADMIN'
  const [choice, setChoice] = useState(progress?.checkCards ? '' : 'new')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState('')
  const trainers = useList<Trainer>('/trainers', token)
  const accounts = useList<Account>('/users', token)
  const freeCards = trainers.items.filter(t => !accounts.items.some(a => a.trainerId === t.id))
  const listStatus = trainers.status || accounts.status

  // Keep only confirmed IDs and the login so a failed binding can be retried after navigation.
  function remember(next: Progress) {
    setProgress(next)
    sessionStorage.setItem(storageKey, JSON.stringify(next))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const text = (name: string) => String(fields.get(name) ?? '').trim()
    const password = String(fields.get('password') ?? '')
    const login = progress?.login ?? text('login')
    const profile = { lastName: text('lastName'), firstName: text('firstName'),
      birthDate: text('birthDate') || undefined, middleName: text('middleName') || undefined, phone: text('phone'), specialization: text('specialization') }
    setError('')
    if (!progress && password !== fields.get('repeat')) { setError('Пароли не совпадают.'); return }
    if (!admin && !progress?.trainerId && choice === 'new' && (!profile.firstName || !profile.lastName || !profile.specialization)) {
      setError('Заполни имя, фамилию и специализацию.'); return
    }
    setBusy(true)
    let current = progress
    try {
      if (admin) {
        const {firstName,lastName,middleName,phone} = profile
        await api('/users/admins', token, {method:'POST',body:JSON.stringify({login,password,firstName,lastName,middleName,phone})})
        setCreated(login)
        return
      }
      if (!current && choice === 'new') {
        await api('/users/trainers', token, {method:'POST',body:JSON.stringify({login,password,...profile})})
        setCreated(login)
        return
      }
      if (!current) {
        await api('/users/link-trainer',token,{method:'POST',body:JSON.stringify({login,password,trainerId:Number(choice)})})
        setCreated(login)
        return
      }
      if (!current.trainerId) {
        let trainerId: number
        if (choice === 'new') {
          remember({...current, checkCards: true})
          try {
            const trainer = await api<Trainer>('/trainers', token, {method: 'POST', body: JSON.stringify(profile)})
            trainerId = trainer.id
          } catch (reason) {
            if (reason instanceof ApiError && reason.status < 500) remember(current)
            else { setChoice(''); trainers.refresh() }
            throw reason
          }
        } else {
          trainerId = Number(choice)
          if (!freeCards.some(t => t.id === trainerId)) throw new Error('Выбери свободную карточку преподавателя.')
        }
        current = { userId: current.userId, login, trainerId }
        remember(current)
      }
      try {
        await api('/users/' + current.userId, token, {method: 'PATCH', body: JSON.stringify({trainerId: current.trainerId})})
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 409) {
          remember({userId: current.userId, login})
          setChoice('')
          accounts.refresh()
          trainers.refresh()
        }
        throw reason
      }
      sessionStorage.removeItem(storageKey)
      setProgress(null)
      setCreated(login)
    } catch (reason) {
      setError(reason instanceof ApiError || (reason instanceof Error && !(reason instanceof TypeError))
        ? reason.message : 'Нет подтверждения от сервера. Проверьте созданные записи перед повтором.')
    } finally { setBusy(false) }
  }

  return <section className="registration">
    <h2>Добавить пользователя</h2>
    {created ? <p role="status">Учётная запись {created} создана.</p> :
      <form onSubmit={submit}>
        <fieldset className="edit-fields" disabled={busy}>
          <legend>Тип пользователя</legend>
          <label>Создать карточку<select value={kind} disabled={!!progress} onChange={e=>{setKind(e.target.value); setError('')}}>
            <option value="TRAINER">Карточка преподавателя</option>{canCreateAdmin && <option value="ADMIN">Карточка администратора</option>}
          </select></label>
          {progress?.trainerId ? <p>Карточка выбрана. Осталось подтвердить привязку к логину.</p> : <>
            {progress?.checkCards && <p>Проверь список: если карточка уже появилась, выбери её для продолжения.</p>}
            {!admin && freeCards.length > 0 && !linkExisting && choice === 'new' && <button type="button" onClick={()=>{setLinkExisting(true);setChoice('')}}>Привязать существующую карточку</button>}
            {!admin && (linkExisting || progress?.checkCards || choice !== 'new') && <label>Использовать карточку<select aria-label="Карточка преподавателя" value={choice} onChange={e => {setChoice(e.target.value);setLinkExisting(e.target.value !== 'new')}} required>
              <option value="" disabled>Выбрать карточку</option>
              <option value="new">Создать новую карточку</option>
              {freeCards.map(t => <option value={t.id} key={t.id}>{fullName(t)}</option>)}
            </select></label>}
            {(admin || choice === 'new') && <>
              <div className="pair">
                <label>Фамилия<input pattern={personPattern} title={nameHint} name="lastName" required /></label>
                <label>Имя<input pattern={personPattern} title={nameHint} name="firstName" required /></label>
              </div>
              <label>Отчество<input pattern={personPattern} title={nameHint} name="middleName" /></label>
              {!admin && <label>Дата рождения (по желанию)<input type="date" min="1901-01-01" max={todayInStudio()} name="birthDate" /></label>}
              <label>Телефон (+79991234567)<input type="tel" pattern={phonePattern} title="Российский номер, например +79991234567" name="phone" required placeholder="+79991234567" aria-label={phoneHint} /></label>
              {!admin && <label>Специализация<input name="specialization" required /></label>}
            </>}
            {listStatus && <small role="status">{listStatus}</small>}
          </>}
        </fieldset>
        <fieldset className="edit-fields" disabled={busy}>
          <legend>Данные для входа</legend>
          {progress ? <p>Логин {progress.login} уже создан.</p> : <>
            <label>Логин<input name="login" pattern="(?=.*[A-Za-z])\S+" title="Без пробелов, минимум одна английская буква" required autoComplete="off" /></label>
            <label>Пароль<input name="password" type="password" required minLength={8} maxLength={128}
              pattern=".*[0-9].*" autoComplete="new-password" aria-describedby="password-help" /></label>
            <small id="password-help">От 8 до 128 символов, минимум одна цифра.</small>
            <label>Повторите пароль<input name="repeat" type="password" required autoComplete="new-password" /></label>
          </>}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy || (!admin && !progress?.trainerId && !choice)}>
          {busy ? 'Сохранение…' : progress ? 'Завершить привязку' : 'Создать пользователя'}
        </button>
      </form>}
    <button className="link" disabled={busy} onClick={back}>К списку преподавателей</button>
  </section>
}
