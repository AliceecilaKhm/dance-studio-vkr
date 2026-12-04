import { useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './studio-api'

export default function Registration({token, back}: {token:string; back:()=>void}) {
  const [error,setError] = useState('')
  const [created,setCreated] = useState('')
  const [busy,setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const login = String(fields.get('login')).trim()
    const password = String(fields.get('password'))
    setCreated('')
    setError('')
    if (password !== fields.get('repeat')) { setError('Пароли не совпадают.'); return }
    setBusy(true)
    try {
      await api('/users',token,{method:'POST',body:JSON.stringify({login,password})})
      setCreated('Аккаунт '+login+' создан.')
      form.reset()
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось создать аккаунт.') }
    finally { setBusy(false) }
  }
  return <section className="registration"><h2>Учётная запись преподавателя</h2>
      <form onSubmit={submit}>
        <label>Логин<input name="login" pattern="\S+" required autoComplete="off"/></label>
        <label>Пароль<input name="password" type="password" required minLength={8} maxLength={128} pattern=".*[0-9].*" autoComplete="new-password" aria-describedby="password-help"/></label>
        <small id="password-help">От 8 до 128 символов, минимум одна цифра.</small>
        <label>Повторите пароль<input name="repeat" type="password" required autoComplete="new-password"/></label>
        {error && <p role="alert">{error}</p>}{created && <p role="status">{created}</p>}
        <button className="primary" disabled={busy}>{busy?'Создание…':'Создать аккаунт'}</button>
      </form><button className="link" onClick={back}>К учётным записям</button>
    </section>
}
