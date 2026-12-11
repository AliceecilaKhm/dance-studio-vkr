import { useState } from 'react'
import type { StudioUser } from './auth'
import { api } from './studio-api'
import { fullName, useList } from './studio-data'
import { Modal } from './Editor'
import { kinds, currency, errorText, type Tariff } from './billing-data'
import { SubscriptionForm, TariffForm } from './BillingForms'
import { PlanList } from './SubscriptionList'
import './billing.css'

export default function Billing({
  token,
  user,
}: {
  token: string
  user: StudioUser
}) {
  const tariffs = useList<Tariff>('/tariffs', token)
  const admin = user.role === 'ADMIN'
  const [tab, setTab] = useState<'plans' | 'tariffs'>('plans')
  const [dialog, setDialog] = useState<'tariff' | 'plan' | Tariff | null>(null)
  const [month, setMonth] = useState('')
  const [revision, refresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function generate() {
    setBusy(true)
    setMessage('')
    try {
      const result = await api<{
        issuedOn:string
        month: string
        created: number
        groupsWithoutTariff: { name: string }[]
      }>('/subscriptions/generate-month', token, { method: 'POST' })
      setMonth(result.month)
      refresh((r) => r + 1)
      setMessage(
        'Выпуск ' +
          result.issuedOn.slice(2).split('-').reverse().join('.') +
          ': ' +
          result.created +
          '.' +
          (result.groupsWithoutTariff.length
            ? ' Без месячного тарифа: ' +
              result.groupsWithoutTariff.map((g) => g.name).join(', ') +
              '.'
            : ''),
      )
    } catch (reason) {
      setMessage(errorText(reason))
    } finally {
      setBusy(false)
    }
  }
  function saved() {
    if (dialog === 'plan') {
      setMonth('')
      setTab('plans')
    } else {
      tariffs.refresh()
      setTab('tariffs')
    }
    refresh((r) => r + 1)
    setMessage('')
    setDialog(null)
  }
  return (
    <section className="billing">
      <nav className="tabs" aria-label="Раздел оплаты">
        <button aria-pressed={tab === 'plans'} onClick={() => setTab('plans')}>
          {admin ? 'Абонементы' : 'Мои абонементы'}
        </button>
        <button
          aria-pressed={tab === 'tariffs'}
          onClick={() => setTab('tariffs')}
        >
          Тарифы
        </button>
      </nav>
      {tab === 'plans' ? (
        <>
          <div className="bill-tools">
            <label>
              Месяц начала
              <input
                type="month" min="1900-01" max="9999-12"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              />
            </label>
            {month && <button onClick={() => setMonth('')}>Все месяцы</button>}
            <button
              className="primary"
              disabled={!!tariffs.status}
              onClick={() => setDialog('plan')}
            >
              Оформить абонемент
            </button>
            {admin && (
              <button disabled={busy} onClick={generate}>
                Выпустить за текущий месяц
              </button>
            )}
          </div>
          {message && <p role="status">{message}</p>}
          <PlanList
            key={month + ':' + revision}
            path={'/subscriptions' + (month ? '?month=' + month : '')}
            token={token}
            accountId={user.id}
          />
        </>
      ) : (
        <>
            <div className="bill-tools">
              <button className="primary" onClick={() => setDialog('tariff')}>
                Новый тариф
              </button>
            </div>
          <div className="tariff-grid">
            {tariffs.items.map((t) => (
              <article className="group-tile tariff-card" data-cover={{MONTHLY_GROUP:0,INDIVIDUAL:1,ONE_TIME:2}[t.type]} key={t.id}>
                <span className="group-cover" aria-hidden="true"><i/><i/><i/></span>
                <div className="plan-copy">
                <small>
                  {kinds[t.type]} · {t.isActive ? 'Действует' : 'В архиве'}
                </small>
                <h3>{t.name}</h3>
                <small>{t.trainer ? 'Личный тариф · ' + fullName(t.trainer) : 'Тариф студии'}</small>
                <strong>{currency(t.price)}</strong>
                <span>{t.group?.name ?? 'Все группы'}</span>
                {t.lessonCount != null && (
                  <span>Занятий · {t.lessonCount}</span>
                )}
                {t.type === 'MONTHLY_GROUP' ? (
                  <span>Календарный месяц</span>
                ) : (
                  t.durationDays != null && <span>Дней · {t.durationDays}</span>
                )}
                {(admin || t.trainerId != null) && (
                  <button onClick={() => setDialog(t)}>Изменить тариф</button>
                )}
                </div>
              </article>
            ))}
          </div>
          {!tariffs.status && !tariffs.items.length && <p>Тарифов пока нет.</p>}
        </>
      )}
      {tariffs.status && (
        <p role="status">
          {tariffs.status}{' '}
          {tariffs.status !== 'Загрузка…' && (
            <button onClick={tariffs.refresh}>
              Повторить загрузку тарифов
            </button>
          )}
        </p>
      )}
      {dialog && (
        <Modal
          title={
            dialog === 'plan'
              ? 'Оформить абонемент'
              : dialog === 'tariff'
                ? 'Новый тариф'
                : 'Изменить тариф'
          }
          close={() => setDialog(null)}
        >
          {dialog === 'plan' ? (
            <SubscriptionForm
              token={token}
              tariffs={tariffs.items}
              admin={admin}
              saved={saved}
            />
          ) : (
            <TariffForm
              admin={admin}
              token={token}
              tariff={typeof dialog === 'object' ? dialog : undefined}
              saved={saved}
            />
          )}
        </Modal>
      )}
    </section>
  )
}
