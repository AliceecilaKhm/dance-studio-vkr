export type PaymentDraft = { date: string; amount: string; method: string; note: string }
export type Reminder = { accountId: number; id: string; title: string; due: string; done: boolean; created: number }
type SavedPayment = { accountId: number; rowKey: string; value: PaymentDraft }

let connection: Promise<IDBDatabase> | undefined

function openStudio(): Promise<IDBDatabase> {
  if (connection) return connection
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('zvezda-studio', 1)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('payments', {keyPath: ['accountId', 'rowKey']})
      db.createObjectStore('reminders', {keyPath: ['accountId', 'id']}).createIndex('account', 'accountId')
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); connection = undefined }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch((error: unknown) => { connection = undefined; throw error })
  return connection
}

// Resolve writes after the browser has committed the transaction.
async function transact<T>(name: string, mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openStudio()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode)
    const request = operation(tx.objectStore(name))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error ?? new Error('Операция прервана'))
  })
}

export async function localGroupPayments(accountId: number, groupId: number, month: string) {
  const prefix = groupId + '/'
  const range = IDBKeyRange.bound([accountId, prefix], [accountId, prefix + '\uffff'])
  const rows: SavedPayment[] = await transact('payments', 'readonly', store => store.getAll(range))
  return rows.filter(row => row.rowKey.split('/')[2] === month)
}

export function listReminders(accountId: number): Promise<Reminder[]> {
  return transact('reminders', 'readonly', store => store.index('account').getAll(accountId))
}

export function saveReminder(task: Reminder) {
  return transact('reminders', 'readwrite', store => store.put(task))
}
