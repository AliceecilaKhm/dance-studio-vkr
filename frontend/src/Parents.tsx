import { useRef, useState } from 'react'
import { Modal } from './Editor'
import { fullName, useList, type Student } from './studio-data'

type Parent = { id: number; lastName: string; firstName: string; middleName: string | null; phone: string; email: string; messenger: string | null }
const contactFields = [
  ['lastName', 'Фамилия', 'text'], ['firstName', 'Имя', 'text'],
  ['middleName', 'Отчество (по желанию)', 'text'], ['phone', 'Телефон', 'tel'], ['email', 'Электронная почта', 'email'],
  ['messenger', 'Мессенджер (по желанию)', 'text'],
] as const

export function parentPayload(form: FormData) {
  const parents = form.getAll('newParent').map(key => Object.fromEntries(
    contactFields.map(([field]) => [field, String(form.get('parent-' + key + '-' + field) ?? '').trim()])
  ))
  return { parents, parentIds: form.getAll('parentId').map(Number) }
}

export function ParentFields({ token }: { token: string }) {
  const directory = useList<Parent>('/children/parents', token)
  const next = useRef(1)
  const [rows, setRows] = useState([{ key: 0, existing: false, id: '' }])
  return <>
    {rows.map((row, index) => <fieldset key={row.key} className="edit-fields">
      <legend>Родитель {index + 1}</legend>
      {!!directory.items.length && <label>Контакт
        <select value={row.existing ? 'existing' : 'new'} onChange={e => setRows(rows.map(r =>
          r.key === row.key ? { ...r, existing: e.target.value === 'existing', id: '' } : r))}>
          <option value="new">Новый родитель</option><option value="existing">Выбрать из добавленных</option>
        </select>
      </label>}
      {row.existing ? <label>Родитель
        <select name="parentId" required value={row.id} onChange={e => setRows(rows.map(r =>
          r.key === row.key ? { ...r, id: e.target.value } : r))}>
          <option value="">Выберите родителя</option>
          {directory.items.map(p => <option key={p.id} value={p.id}
            disabled={rows.some(r => r.key !== row.key && r.id === String(p.id))}>
            {fullName(p)} · {p.phone}
          </option>)}
        </select>
      </label> : <>
        <input type="hidden" name="newParent" value={row.key} />
        {contactFields.map(([field, label, type]) => <label key={field}>{label}
          <input name={'parent-' + row.key + '-' + field} type={type} required={field !== 'messenger' && field !== 'middleName'} />
        </label>)}
      </>}
      {rows.length > 1 && <button type="button" onClick={() => setRows(rows.filter(r => r.key !== row.key))}>Убрать родителя</button>}
    </fieldset>)}
    {directory.status && directory.status !== 'Загрузка…' && <p role="status">{directory.status} <button type="button" onClick={directory.refresh}>Повторить загрузку контактов</button></p>}
    <button type="button" onClick={() => setRows([...rows, { key: next.current++, existing: false, id: '' }])}>Добавить ещё родителя</button>
  </>
}

export function ParentCard({ student, token, close }: { student: Student; token: string; close: () => void }) {
  const contacts = useList<Parent>('/children/' + student.id + '/parents', token)
  return <Modal title={'Родители · ' + fullName(student)} close={close}>
    {contacts.status ? <p role="status">{contacts.status}</p> : contacts.items.length === 0
      ? <p>Контакты родителей пока не добавлены.</p>
      : contacts.items.map(p => <section key={p.id}>
        <h3>{fullName(p)}</h3>
        <dl className="facts">
          <div><dt>Телефон</dt><dd>{p.phone}</dd></div>
          <div><dt>Электронная почта</dt><dd>{p.email}</dd></div>
          {p.messenger && <div><dt>Мессенджер</dt><dd>{p.messenger}</dd></div>}
        </dl>
      </section>)}
  </Modal>
}
