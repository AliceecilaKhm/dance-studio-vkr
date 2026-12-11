import { ParentCard, ParentFields, parentPayload } from './Parents'
import { childStatus } from './studio-data'
import { useState } from 'react'
import { useList, fullName } from './studio-data'
import type { Group, Student, Trainer } from './studio-data'
import Editor, { Modal } from './Editor'
import type { Field } from './Editor'
import { api } from './studio-api'
type Props = { token: string; close: () => void; saved: () => void }
export function GroupForm({
  token,
  close,
  saved,
  group,
}: { group?: Group } & Props) {
  return (
    <Modal
      title={group ? 'Редактировать группу' : 'Новая группа'}
      close={close}
    >
      <Editor
        token={token}
        path={group ? '/groups/' + group.id : '/groups'}
        method={group ? 'PATCH' : 'POST'}
        saved={saved}
        unchanged={close}
        fields={[
          { name: 'name', label: 'Название', value: group?.name },
          {
            name: 'status',
            label: 'Статус',
            value: group?.status ?? 'ACTIVE',
            options: [
              { value: 'ACTIVE', label: 'Активная' },
              { value: 'ARCHIVED', label: 'В архиве' },
            ],
          },
        ]}
      />
    </Modal>
  )
}
function names(p?: Trainer | Student): Field[] {
  return [
    { name: 'lastName', label: 'Фамилия', value: p?.lastName },
    { name: 'firstName', label: 'Имя', value: p?.firstName },
    {
      name: 'middleName',
      label: 'Отчество',
      optional: true,
      value: p?.middleName,
    },
  ]
}
export function StudentForm({
  token,
  close,
  saved,
  student,
  groups,
}: { student?: Student; groups: Group[] } & Props) {
  const [family,setFamily] = useState(false)
  return (
    <Modal
      title={student ? 'Редактировать ученика' : 'Новый ученик'}
      close={close}
    >
      <Editor
        token={token}
        saved={saved}
        unchanged={close}
        method={student ? 'PATCH' : 'POST'}
        path={student ? '/children/' + student.id : '/children'}
        extraData={student ? undefined : parentPayload}
        fields={[
          ...names(student),
          {name:'phone',label:'Телефон ученика',type:'tel',optional:true,value:student?.phone},
          {
            name: 'groupId',
            label: 'Группа',
            numeric: true,
            value: student?.groupId,
            options: groups.map((g) => ({ value: g.id, label: g.name })),
          },
          {
            name: 'birthDate',
            label: 'Дата рождения',
            optional: true,
            type: 'date',
            value: student?.birthDate?.slice(0, 10),
          },
          {
            name: 'heightCm',
            label: 'Рост, см',
            type: 'number',
            numeric: true,
            optional: true,
            value: student?.heightCm,
          },
          {
            name: 'shoeSize',
            label: 'Размер обуви',
            type: 'number',
            numeric: true,
            optional: true,
            step: 'any',
            value: student?.shoeSize,
          },
          {
            name: 'status',
            label: 'Статус',
            value: student?.status ?? 'ACTIVE',
            options: childStatus,
          },
        ]}
      >
        {!student && <ParentFields token={token} />}
      </Editor>
      {student && <button onClick={()=>setFamily(true)}>Изменить данные родителей</button>}
      {student && family && <ParentCard editable student={student} token={token} close={()=>setFamily(false)}/> }
    </Modal>
  )
}
export type TrainerRecord = Trainer & { groups: { group: Group }[] }
export function TrainerForm({
  token,
  close,
  saved,
  trainer,
}: { trainer: Trainer } & Props) {
  return (
    <Modal
      title="Редактировать преподавателя"
      close={close}
    >
      <Editor
        token={token}
        saved={saved}
        unchanged={close}
        method="PATCH"
        path={'/trainers/' + trainer.id}
        fields={[
          ...names(trainer),
          { name: 'birthDate', label: 'Дата рождения', type: 'date', optional: true, value: trainer.birthDate?.slice(0, 10) },
          {
            name: 'phone',
            label: 'Телефон',
            type: 'tel',
            value: trainer.phone,
          },
          {
            name: 'specialization',
            label: 'Специализация',
            value: trainer.specialization,
          },
        ]}
      />
    </Modal>
  )
}
export function TrainerCard({
  trainer,
  token,
  admin,
  close,
  changed,
}: {
  trainer: TrainerRecord
  token: string
  admin: boolean
  close: () => void
  changed: () => void
}) {
  const groups = useList<Group>('/groups', token),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [selected, select] = useState('')
  async function assign(id: number, method: string) {
    setBusy(true)
    setError('')
    try {
      await api('/trainers/' + trainer.id + '/groups/' + id, token, { method })
      select('')
      changed()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={fullName(trainer)} close={close}>
      <p>
        {trainer.specialization} · {trainer.phone}
        {trainer.birthDate && <> · Дата рождения: {trainer.birthDate.slice(0, 10).split('-').reverse().join('.')}</>}
      </p>
      <h3>Группы преподавателя</h3>
      {!trainer.groups.length && <p>Группы ещё не назначены.</p>}
      <ul className="rows">
        {trainer.groups.map(({ group: g }) => (
          <li key={g.id}>
            {g.name}
            {admin && (
              <button disabled={busy} onClick={() => assign(g.id, 'DELETE')}>
                Снять назначение
              </button>
            )}
          </li>
        ))}
      </ul>
      {admin && (
        <>
          <label>
            Назначить группу
            <select value={selected} onChange={(e) => select(e.target.value)}>
              <option value="">Выбрать</option>
              {groups.items
                .filter((g) => !trainer.groups.some((a) => a.group.id === g.id))
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </select>
          </label>
          <button
            disabled={!selected || busy}
            onClick={() => assign(Number(selected), 'PUT')}
          >
            Назначить
          </button>
          {groups.status && <p>{groups.status}</p>}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  )
}
type Account = {
  firstName:string|null; lastName:string|null; middleName:string|null; phone:string|null
  trainerId: number | null
  id: number
  login: string
  role: string
  isActive: boolean
  createdAt: string
}
export function Accounts({ token, viewerId }: { token: string; viewerId:number }) {

  const [promoting, setPromoting] = useState(false)
  const [roleError, setRoleError] = useState('')
  async function promote(person: Account) {
    const revoke = person.role === 'ADMIN'
    if (!window.confirm((revoke ? 'Снять права администратора у ' : 'Выдать права администратора пользователю ') + person.login + '?')) return
    setPromoting(true)
    setRoleError('')
    try {
      await api('/users/' + person.id + (revoke ? '/demote' : '/promote'), token, {method:'PATCH'})
      select(null)
      refresh()
    } catch (e) { setRoleError(e instanceof Error ? e.message : 'Не удалось изменить роль') }
    finally { setPromoting(false) }
  }
  const trainers = useList<Trainer>('/trainers', token)
  const { items, status, refresh } = useList<Account>('/users', token),
    [selected, select] = useState<Account | null>(null)
  const viewer = items.find(account=>account.id===viewerId)
  function canManage(target:Account) {
    if (!viewer) return false
    if (target.login==='studio_admin') return viewer.id===target.id
    return viewer.login==='studio_admin' || viewer.trainerId===null || target.role!=='ADMIN' || target.trainerId!==null
  }
  return (
    <>
      <h2>Учётные записи</h2>
      {roleError && <p role="alert">{roleError}</p>}
      {status || (
        <ul className="rows account-rows">
          {items.map((a) => (
            <li key={a.id}>
              {[a.lastName,a.firstName,a.middleName].filter(Boolean).join(' ') || trainers.items.filter(t=>t.id===a.trainerId).map(fullName).join('')} {a.login} · {a.role === 'ADMIN' ? 'Администратор' : 'Преподаватель'}
              <button onClick={() => {setRoleError('');select(a)}}>Карточка</button>
              {canManage(a) && a.trainerId!==null && a.isActive && (a.role === 'TRAINER' || (a.trainerId && a.id !== viewerId)) && <button disabled={promoting} onClick={() => promote(a)}>{a.role === 'ADMIN' ? 'Снять права администратора' : 'Выдать права администратора'}</button>}
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <Modal title={selected.login} close={() => select(null)}>
          <p>{selected.role === 'ADMIN' ? 'Администратор' : 'Преподаватель'}</p>
          <p>{[selected.lastName,selected.firstName,selected.middleName].filter(Boolean).join(' ')} {selected.phone}</p>
          {canManage(selected) && selected.id !== viewerId && <button disabled={promoting} onClick={async ()=>{
            if (!window.confirm((selected.isActive ? 'Отключить вход для ' : 'Восстановить вход для ') + selected.login + '?')) return
            setPromoting(true)
            try {await api('/users/'+selected.id+(selected.isActive?'/disable':'/enable'),token,{method:'PATCH'});select(null);refresh()}
            catch(e){setRoleError(e instanceof Error ? e.message : 'Не удалось отключить запись')}
            finally{setPromoting(false)}
          }}>{selected.isActive ? 'Отключить учётную запись' : 'Восстановить доступ'}</button>}
          <p>{selected.isActive ? 'Активен' : 'Отключён'}</p>
          <p>
            Дата регистрации:{' '}
            {new Date(selected.createdAt).toLocaleDateString('ru-RU')}
          </p>
          {canManage(selected) && selected.trainerId!==null && selected.isActive && (selected.role === 'TRAINER' || (selected.trainerId != null && selected.id !== viewerId)) && <button disabled={promoting} onClick={() => promote(selected)}>{selected.role === 'ADMIN' ? 'Снять права администратора' : 'Выдать права администратора'}</button>}
          {roleError && <p role="alert">{roleError}</p>}
          {canManage(selected) && selected.role === 'TRAINER' && (trainers.status || <Editor
            token={token}
            method="PATCH"
            path={`/users/${selected.id}`}
            fields={[{
              name: 'trainerId',
              label: 'Карточка преподавателя',
              numeric: true,
              value: selected.trainerId,
              options: trainers.items
                .filter(t => !items.some(a => a.id !== selected.id && a.trainerId === t.id))
                .map(t => ({ value: t.id, label: fullName(t) })),
            }]}
            unchanged={() => select(null)}
            saved={() => { select(null); refresh() }}
          />)}
        </Modal>
      )}
    </>
  )
}
