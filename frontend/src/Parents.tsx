import { nameHint,personPattern,phoneHint,phonePattern } from './form-limits'
import { useRef, useState } from 'react'
import { api } from './studio-api'
import Editor, { Modal } from './Editor'
import { fullName, useList, type Student } from './studio-data'

type Messenger = { id: number; name: string }
type Parent = { id: number; lastName: string; firstName: string; middleName: string | null; phone: string; email: string; messenger: string | null; messengerType: Messenger | null }
const contactFields = [
  ['lastName', 'Фамилия', 'text'], ['firstName', 'Имя', 'text'],
  ['middleName', 'Отчество (по желанию)', 'text'], ['phone', 'Телефон', 'tel'], ['email', 'Электронная почта', 'email'],
] as const

export function parentPayload(form: FormData) {
  const parents = form.getAll('newParent').map(key => {
    const prefix = 'parent-' + key + '-'
    const messengerId = form.get(prefix + 'messengerId')
    return {
      ...Object.fromEntries(contactFields.map(([field]) => [field, String(form.get(prefix + field) ?? '').trim()])),
      middleName: String(form.get(prefix + 'middleName') ?? '').trim() || undefined,
      messengerId: messengerId ? Number(messengerId) : undefined,
    }
  })
  return { parents, parentIds: form.getAll('parentId').map(Number) }
}

export function ParentFields({ token }: { token: string }) {
  const directory = useList<Parent>('/children/parents', token)
  const messengers = useList<Messenger>('/messengers', token)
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
          <input name={'parent-' + row.key + '-' + field} type={type} placeholder={type === 'tel' ? '+79991234567' : type === 'email' ? 'name@example.ru' : undefined} title={type === 'tel' ? phoneHint : type === 'text' ? nameHint : undefined}
            pattern={type === 'tel' ? phonePattern : type === 'text' ? personPattern : undefined} required={field !== 'middleName'} />
        </label>)}
        <label>Мессенджер (по желанию)
          <select name={'parent-' + row.key + '-messengerId'} defaultValue="">
            <option value="">Не указан</option>
            {messengers.items.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
      </>}
      {rows.length > 1 && <button type="button" onClick={() => setRows(rows.filter(r => r.key !== row.key))}>Убрать родителя</button>}
    </fieldset>)}

    {messengers.status && <p role="status">{messengers.status} <button type="button" onClick={messengers.refresh}>Обновить список мессенджеров</button></p>}
    {directory.status && directory.status !== 'Загрузка…' && <p role="status">{directory.status} <button type="button" onClick={directory.refresh}>Повторить загрузку контактов</button></p>}
    <button type="button" onClick={() => setRows([...rows, { key: next.current++, existing: false, id: '' }])}>Добавить ещё родителя</button>
  </>
}

export function ParentCard({ student, token, close, editable }: { editable?:boolean; student: Student; token: string; close: () => void }) {
  const [editing,setEditing] = useState<number|null>(null)
  const directory = useList<Messenger>('/messengers',token)
  const contacts = useList<Parent>('/children/' + student.id + '/parents', token)
  return <Modal title={'Родители · ' + fullName(student)} close={close}>
    {contacts.status ? <p role="status">{contacts.status}</p> : contacts.items.length === 0
      ? <p>Контакты родителей пока не добавлены.</p>
      : contacts.items.map(p => <section key={p.id}>
        <h3>{fullName(p)}</h3>
        {editable && <button onClick={()=>setEditing(editing===p.id ? null : p.id)}>{editing===p.id?'Отмена':'Изменить родителя'}</button>}
        {editing===p.id && <><p>Изменения будут видны в карточках всех детей этого родителя.</p><Editor path={'/children/parents/'+p.id} method="PATCH" token={token}
          fields={[...contactFields.map(([name,label,type])=>({name,label,type,optional:name==='middleName',value:p[name]})),
            {name:'messengerId',label:'Мессенджер',optional:true,numeric:true,value:p.messengerType?.id,options:directory.items.map(m=>({value:m.id,label:m.name}))}]}
          saved={()=>{setEditing(null);contacts.refresh()}} unchanged={()=>setEditing(null)} /></>}
        <dl className="facts">
          <div><dt>Телефон</dt><dd>{p.phone}</dd></div>
          <div><dt>Электронная почта</dt><dd>{p.email}</dd></div>
          {(p.messengerType || p.messenger) && <div><dt>Мессенджер</dt><dd>{p.messengerType?.name ?? p.messenger}</dd></div>}
        </dl>
      </section>)}
  </Modal>
}

export function MessengerDirectory({token,refresh}:{token:string;refresh:()=>void}) {
  const messengers = useList<Messenger>('/messengers',token)
  const [open,setOpen] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState('')
  async function addMessenger() {
    if (saving || !name.trim()) return
    setSaving(true)
    setFeedback('')
    try {
      const item = await api<Messenger>('/messengers', token, { method: 'POST', body: JSON.stringify({ name: name.trim() }) })
      setName('')
      messengers.refresh(); refresh()
      setFeedback('В список добавлен ' + item.name)
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Не удалось сохранить мессенджер')
    } finally {
      setSaving(false)
    }
  }
  return <><button type="button" onClick={()=>setOpen(true)}>Справочник мессенджеров</button>{open && <Modal title="Справочник мессенджеров" close={()=>setOpen(false)}><div className="messenger-directory">
      <ul>{messengers.items.map(m=><li key={m.id}>{m.name}</li>)}</ul><label>Название мессенджера<input value={name} maxLength={80}
        onChange={e => setName(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void addMessenger() } }} /></label>
      <button type="button" disabled={saving || !name.trim()} onClick={addMessenger}>Добавить в справочник</button>
      {feedback && <p role="status">{feedback}</p>}
    </div></Modal>}</>
}
