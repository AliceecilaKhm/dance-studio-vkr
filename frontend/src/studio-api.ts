export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch('/api'+path, {
    ...options, headers: { Authorization: 'Bearer '+token, ...(options.body ? {'Content-Type':'application/json'} : {}) },
  })
  if (!response.ok) {
    const body = await response.json().catch(()=>({}))
    const message = Array.isArray(body.message) ? body.message.join('. ') : body.message
    throw new ApiError(response.status, response.status === 401 ? 'Сессия истекла. Войди снова.' : message || 'Не удалось получить ответ сервера.')
  }
  if(response.status===204) return undefined as T
  return response.json()
}
