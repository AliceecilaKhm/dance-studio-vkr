import { useEffect, useState } from 'react'
import { api } from './studio-api'

export type Person = {
  id: number
  firstName: string
  lastName: string
  middleName?: string | null
}
export type Student = Person & {
  phone: string | null
  groupId: number
  group?: { name: string }
  birthDate: string | null
  heightCm: number | null
  shoeSize: string | null
  status: string
}
export type Group = {
  id: number
  name: string
  status: string
  children: Student[]
}
export type Trainer = Person & { specialization: string; phone: string; birthDate?: string | null }
export const fullName = (p: Person) =>
  [p.lastName, p.firstName, p.middleName].filter(Boolean).join(' ')
export function useList<T>(path: string, token: string) {
  const [revision, setRevision] = useState(0)
  const [items, setItems] = useState<T[]>([])
  const [status, setStatus] = useState('Загрузка…')
  useEffect(() => {
    const abort = new AbortController()
    api<T[]>(path, token, { signal: abort.signal })
      .then((result) => {
        if (!abort.signal.aborted) {
          setItems(result)
          setStatus('')
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) setStatus(e.message)
      })
    return () => abort.abort()
  }, [path, token, revision])
  return { items, status, refresh: () => setRevision((value) => value + 1) }
}

export const childStatus = [
  { value: 'ACTIVE', label: 'Активен' },
  { value: 'INACTIVE', label: 'Неактивен' },
]
