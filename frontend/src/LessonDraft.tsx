import { SlotForm } from './ScheduleTools'
import { useState } from 'react'
import { fullName, useList } from './studio-data'
import type { Group, Student, Trainer } from './studio-data'

type Props = {
  date: string
  hour: number
  admin: boolean
  token: string
  saved: () => void
  close: () => void
}
export default function LessonDraft({
  date,
  hour,
  admin,
  token,
  close,
  saved,
}: Props) {
  const [kind, setKind] = useState('Разовое групповое')
  const groups = useList<Group>('/groups', token)
  const students = useList<Student>('/children', token)
  const trainers = useList<Trainer>('/trainers', token)
  const individual = kind === 'Индивидуальное'
  const clock = (h: number) => String(h).padStart(2, '0') + ':00'
  return (
    <dialog
      aria-labelledby="new-lesson"
      ref={(n) => {
        if (n && !n.open) n.showModal()
      }}
      onClose={close}
    >
      <p className="eyebrow">Расписание</p>
      <h2 id="new-lesson">Новое занятие</h2>
      <div className="draft-fields">
        <label>
          Вид занятия
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option>Разовое групповое</option>
            <option>Индивидуальное</option>
            {admin && <option>Постоянное групповое</option>}
          </select>
        </label>
        {admin && kind === 'Постоянное групповое' ? (
          <SlotForm token={token} date={date} hour={hour} saved={saved} />
        ) : (
          <>
            <label>
              {kind === 'Постоянное групповое'
                ? 'Дата первого занятия'
                : 'Дата'}
              <input type="date" defaultValue={date} />
            </label>
            <div className="pair">
              <label>
                Начало
                <input type="time" defaultValue={clock(hour)} />
              </label>
              <label>
                Окончание
                <input type="time" defaultValue={clock(hour + 1)} />
              </label>
            </div>
            <label>
              {individual ? 'Ученик' : 'Группа'}
              <select key={kind} defaultValue="">
                <option value="">Выбрать</option>
                {individual
                  ? students.items.map((s) => (
                      <option key={s.id} value={s.id}>
                        {fullName(s)}
                      </option>
                    ))
                  : groups.items.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
              </select>
            </label>
            <label>
              Преподаватель
              <select defaultValue="">
                <option value="">Выбрать</option>
                {trainers.items.map((t) => (
                  <option key={t.id} value={t.id}>
                    {fullName(t)}
                  </option>
                ))}
              </select>
            </label>
            {(trainers.status ||
              (individual ? students.status : groups.status)) && (
              <small>
                {trainers.status ||
                  (individual ? students.status : groups.status)}
              </small>
            )}
            <small>
              Предпросмотр формы. Создание занятия подключим отдельно.
            </small>
          </>
        )}
        <button onClick={close}>Закрыть</button>
      </div>
    </dialog>
  )
}
