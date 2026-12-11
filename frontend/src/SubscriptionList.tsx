import { useEffect, useState } from 'react'
import Editor, { Modal } from './Editor'
import PaymentRow from './PaymentRow'
import { fullName, useList, type Group } from './studio-data'
import { localGroupPayments } from './studio-local'
import {
  currency,
  dateLabel,
  kinds,
  statuses,
  studioDate,
  type Plan,
  type Payment,
} from './billing-data'

function PaymentHistory({ token, id }: { token: string; id: number }) {
  const payments = useList<Payment>('/subscriptions/' + id + '/payments', token)
  return (
    <section>
      <h3>История платежей</h3>
      {payments.status ? (
        <p role="status">{payments.status}</p>
      ) : !payments.items.length ? (
        <p>Платежей пока нет.</p>
      ) : (
        <ol className="bill-history">
          {payments.items.map((p) => (
            <li key={p.id}>
              <strong>{currency(p.amount)}</strong> · {dateLabel(p.paymentDate)}{' '}
              · {p.method === 'CASH' ? 'Наличные' : 'Перевод'}
              {p.note && <small>{p.note}</small>}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function PlanDetail({
  plan,
  token,
  accountId,
  collectPayment,
  close,
  refresh,
}: {
  plan: Plan
  token: string
  accountId: number
  collectPayment: boolean
  close: () => void
  refresh: () => void
}) {
  const [edit, setEdit] = useState(false)
  const [historyVersion, setHistoryVersion] = useState(0)
  return (
    <Modal title={'Абонемент №' + plan.id} close={close}>
      <h3>{plan.tariff.name}</h3>
      <dl className="bill-detail">
        {[
          ['Ученик', fullName(plan.child)],
          ['Тип', kinds[plan.tariff.type]],
          [
            'Период',
            dateLabel(plan.startDate) + ' – ' + dateLabel(plan.endDate),
          ],
          ['Статус', statuses[plan.status]],
          ...(plan.trainer ? [['Преподаватель', fullName(plan.trainer)]] : []),
          ...(plan.remainingLessons === null ? [] : [['Осталось занятий', plan.remainingLessons + ' из ' + plan.tariff.lessonCount]]),
          ['Скидка', currency(plan.discountAmount)],
          ['Итоговая стоимость', currency(plan.finalPrice)],
          ['Внесено', currency(plan.paid ?? 0)],
          ['Остаток', currency(plan.balance ?? 0)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {collectPayment && !edit && <PaymentRow plan={plan} token={token} accountId={accountId} refresh={() => {
        setHistoryVersion(version => version + 1)
        refresh()
      }} />}
      <PaymentHistory key={historyVersion} token={token} id={plan.id} />
          {edit ? (
            <Editor
              token={token}
              method="PATCH"
              path={'/subscriptions/' + plan.id}
              fields={[
                {
                  name: 'discountAmount',
                  label: 'Скидка, ₽',
                  type: 'number',
                  step: '0.01',
                  numeric: true,
                  value: plan.discountAmount,
                },
                {
                  name: 'status',
                  label: 'Статус',
                  value: plan.status,
                  options: Object.entries(statuses).map(([value, label]) => ({
                    value,
                    label,
                  })),
                },
              ]}
              saved={() => {
                refresh()
                close()
              }}
              unchanged={close}
            />
          ) : (
            <button onClick={() => setEdit(true)}>Изменить абонемент</button>
          )}
    </Modal>
  )
}

export function PlanList({
  path,
  token,
  accountId,
  group,
}: {
  path: string
  token: string
  accountId: number
  group?: Group
}) {
  const groups = useList<Group>('/groups',token)
  const [groupId,setGroupId] = useState('')
  const list = useList<Plan>(path, token)
  const [kind, setKind] = useState('')
  const [tariff, setTariff] = useState('')
  const [status, setStatus] = useState('')
  const [student, setStudent] = useState('')
  const [unpaid, setUnpaid] = useState(false)
  const tariffs = new Map(list.items.filter(p => !kind || p.tariff.type === kind).map(p => [String(p.tariff.id), p.tariff.name]))
  const visible = list.items.filter(p => (!groupId || String(p.child.groupId)===groupId) && (!kind || p.tariff.type === kind) &&
    (!tariff || String(p.tariff.id) === tariff) && (!status || p.status === status) &&
    fullName(p.child).toLocaleLowerCase().includes(student.trim().toLocaleLowerCase()) &&
    (!unpaid || Number(p.balance) > 0))
  const [selected, setSelected] = useState<number | null>(null)
  const plan = list.items.find((p) => p.id === selected)
  if (list.status)
    return (
      <p role="status">
        {list.status}{' '}
        {list.status !== 'Загрузка…' && (
          <button onClick={list.refresh}>Повторить загрузку</button>
        )}
      </p>
    )
  const withoutMonthly = group?.children.filter(
    (s) =>
      s.status === 'ACTIVE' &&
      !list.items.some(
        (p) =>
          p.childId === s.id &&
          p.tariff.type === 'MONTHLY_GROUP' &&
          p.status !== 'CANCELLED',
      ),
  )
  return (
    <>
      {withoutMonthly && withoutMonthly.length > 0 && (
        <p>
          Без месячного абонемента за выбранный период ·{' '}
          {withoutMonthly.map(fullName).join(', ')}
        </p>
      )}
      <div className="bill-tools">
        <label>Тип тарифа<select value={kind} onChange={e=>{setKind(e.target.value);setTariff('')}}>
          <option value="">Все типы</option>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </select></label>
        <label>Тариф<select value={tariff} onChange={e=>setTariff(e.target.value)}>
          <option value="">Все тарифы</option>{Array.from(tariffs, ([id,name])=><option key={id} value={id}>{name}</option>)}
        </select></label>
        {!group && <>
          <label>Группа ученика<select value={groupId} onChange={e=>setGroupId(e.target.value)}><option value="">Все группы</option>{groups.items.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label>Ученик<input type="search" value={student} onChange={e=>setStudent(e.target.value)} /></label>
          <label>Статус<select value={status} onChange={e=>setStatus(e.target.value)}>
            <option value="">Все статусы</option>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select></label>
          <label><input type="checkbox" checked={unpaid} onChange={e=>setUnpaid(e.target.checked)} />Есть долг</label>
        </>}
      </div>
      {!visible.length ? (
        <p>Абонементов по выбранным условиям нет.</p>
      ) : group ? (
        <div
          className="bill-scroll"
          tabIndex={0}
          role="region"
          aria-label="Абонементы и оплата"
        >
          <table className="bill-table">
            <thead>
              <tr>
                {[
                  'Ученик и абонемент',
                  'К оплате',
                  'Дата платежа',
                  'Сумма, ₽',
                  'Способ',
                  'Примечание',
                  'Действие',
                ].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <PaymentRow
                  key={p.id}
                  plan={p}
                  token={token}
                  accountId={accountId}
                  refresh={list.refresh}
                  open={() => setSelected(p.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="group-grid plan-grid">
          {visible.map(p => (
            <button type="button" className="group-tile plan-tile" key={p.id}
              data-cover={{MONTHLY_GROUP: 0, INDIVIDUAL: 1, ONE_TIME: 2}[p.tariff.type]}
              onClick={() => setSelected(p.id)}>
              <span className="group-cover" aria-hidden="true"><i/><i/><i/></span>
              <span className="plan-copy">
                <small>{kinds[p.tariff.type]} · №{p.id}</small>
                <strong>{fullName(p.child)}</strong>
                <span>{p.tariff.name}</span>
                <small>{dateLabel(p.startDate)} – {dateLabel(p.endDate)} · {statuses[p.status]}</small>
                {p.remainingLessons !== null && <small>Осталось занятий · {p.remainingLessons} из {p.tariff.lessonCount}</small>}
                <span className="plan-total">{p.status === 'CANCELLED' ? 'Отменён' : Number(p.balance) > 0
                  ? 'К оплате · ' + currency(p.balance!) : 'Оплачено полностью'} <b aria-hidden="true">↗</b></span>
              </span>
            </button>
          ))}
        </div>
      )}
      {plan && (
        <PlanDetail
          plan={plan}
          accountId={accountId}
          collectPayment={!group}
          token={token}
          close={() => setSelected(null)}
          refresh={list.refresh}
        />
      )}
    </>
  )
}

function LocalArchive({
  group,
  accountId,
  month,
}: {
  group: Group
  accountId: number
  month: string
}) {
  const [items, setItems] = useState<
    Awaited<ReturnType<typeof localGroupPayments>>
  >([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    localGroupPayments(accountId, group.id, month)
      .then((rows) => {
        if (active) setItems(rows)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [group.id, accountId, month])
  if (failed) return <small>Архив этого браузера недоступен.</small>
  if (!items.length) return null
  return (
    <details>
      <summary>
        Старые записи об оплате из этого браузера · {items.length}
      </summary>
      <p>
        В баланс входят только платежи, внесённые по абонементу на сервере.
        Сверьте старые записи с историей перед внесением.
      </p>
      <ul>
        {items.map((row) => {
          const id = Number(row.rowKey.split('/')[1])
          const child = group.children.find((s) => s.id === id)
          return (
            <li key={row.rowKey}>
              {child ? fullName(child) : 'Ученик №' + id} ·{' '}
              {row.value.date && dateLabel(row.value.date)} ·{' '}
              {currency(row.value.amount)} · {row.value.method} {row.value.note}
            </li>
          )
        })}
      </ul>
    </details>
  )
}

export function GroupBilling({
  group,
  token,
  accountId,
}: {
  group: Group
  token: string
  accountId: number
}) {
  const [month, setMonth] = useState(() => studioDate().slice(0, 7))
  return (
    <section className="billing">
      <label className="bill-month">
        Месяц абонемента
        <input
          type="month" min="1900-01" max="9999-12"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
        />
      </label>
      {month && (
        <>
          <PlanList
            key={month}
            path={'/subscriptions?groupId=' + group.id + '&month=' + month}
            group={group}
            token={token}
            accountId={accountId}
          />
          <LocalArchive
            key={group.id + month}
            group={group}
            accountId={accountId}
            month={month}
          />
        </>
      )}
    </section>
  )
}

function Debts({ month, token }: { month: string; token: string }) {
  const list = useList<Plan>(
    '/subscriptions/debts' + (month ? '?month=' + month : ''),
    token,
  )
  if (list.status)
    return (
      <p role="status">
        {list.status}{' '}
        {list.status !== 'Загрузка…' && (
          <button onClick={list.refresh}>Повторить</button>
        )}
      </p>
    )
  if (!list.items.length) return <p>Долгов за выбранный период нет.</p>
  const kopecks = list.items.reduce(
    (sum, p) => sum + Math.round(Number(p.balance) * 100),
    0,
  )
  return (
    <>
      <p>
        Общий остаток · <strong>{currency(kopecks / 100)}</strong>
      </p>
      <ul className="bill-history">
        {list.items.map((p) => (
          <li key={p.id}>
            <strong>
              {fullName(p.child)} · {currency(p.balance ?? 0)}
            </strong>
            <small>
              {p.tariff.name} · №{p.id} · с {dateLabel(p.startDate)}
            </small>
          </li>
        ))}
      </ul>
    </>
  )
}

export function DebtList({ token }: { token: string }) {
  const [month, setMonth] = useState('')
  return (
    <>
      <div className="bill-tools">
        <label>
          Месяц начала абонемента
          <input
            type="month" min="1900-01" max="9999-12"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </label>
        {month && <button onClick={() => setMonth('')}>Все месяцы</button>}
      </div>
      <Debts key={month} month={month} token={token} />
    </>
  )
}
