export type StudioUser = {
  id: number
  trainerId: number | null
  login: string
  role: 'ADMIN' | 'TRAINER'
}

export async function signIn(login: string, password: string): Promise<string> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  })

  if (response.status === 401) throw new Error('Неверный логин или пароль.')
  if (!response.ok) throw new Error('Не удалось выполнить вход. Проверь, запущен ли сервер студии.')
  const data = await response.json()
  return data.access_token
}

export async function loadProfile(token: string): Promise<StudioUser> {
  const response = await fetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (response.status === 401) throw new Error('Сессия истекла. Войди ещё раз.')
  if (!response.ok) throw new Error('Не удалось загрузить профиль. Попробуй ещё раз.')
  return response.json()
}
