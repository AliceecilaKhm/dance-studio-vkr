import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { Role, TariffType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreatePaymentDto,
  CreateSubscriptionDto,
  CreateTariffDto,
  SubscriptionQuery,
  UpdateSubscriptionDto,
  UpdateTariffDto,
} from './billing.dto';

export type Actor = { role: Role; trainerId: number | null };
type Tx = Prisma.TransactionClient;
const money = (value: number | string) => new Prisma.Decimal(value);
const person = {
  id: true,
  firstName: true,
  lastName: true,
  middleName: true,
} as const;
const details = {
  child: { select: {...person, groupId:true, status: true} },
  trainer: { select: person },
  tariff: true,
  bookings: {
    where: { lesson: { status: { not: 'CANCELLED' } } },
    select: { lesson: { select: { status: true } } },
  },
} as const;
function withLessonBalance({ bookings, ...plan }: Prisma.SubscriptionGetPayload<{ include: typeof details }>) {
  const limit = plan.tariff.lessonCount;
  const completedLessons = bookings.filter(b => b.lesson.status === 'COMPLETED').length;
  return { ...plan, completedLessons,
    remainingLessons: limit === null ? null : Math.max(0, limit - completedLessons),
    availableToBook: limit === null ? null : Math.max(0, limit - bookings.length) };
}
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(
    new Date(),
  );
const asDate = (iso: string) => new Date(iso + 'T00:00:00Z');

function monthRange(month: string) {
  const start = asDate(month + '-01');
  const next = new Date(start);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { gte: start, lt: next };
}

function trainerScope(actor: Actor) {
  if (actor.role === Role.ADMIN) return {};
  if (!actor.trainerId)
    throw new ForbiddenException('Привяжите логин к карточке преподавателя');
  return { trainerId: actor.trainerId };
}

function subscriptionScope(actor: Actor): Prisma.SubscriptionWhereInput {
  if (actor.role === Role.ADMIN) return {};
  return { ...trainerScope(actor), tariff: { type: { in: ['INDIVIDUAL', 'ONE_TIME'] } } };
}

function tariffError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002')
      throw new ConflictException(
        'У группы уже есть действующий месячный тариф',
      );
    if (error.code === 'P2003')
      throw new NotFoundException('Группа не найдена');
    if (error.code === 'P2025') throw new NotFoundException('Тариф не найден');
  }
  throw error;
}

@Injectable()
export class BillingService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private readonly logger = new Logger(BillingService.name);
  constructor(private readonly db: PrismaService) {}

  async onApplicationBootstrap() {
    // Reconcile on startup and at each full hour, including Moscow midnight.
    let issuedMonth = ''
    const run = async () => {
      try {
        const month = today().slice(0,7);
        const issue = !month.endsWith('-07') && issuedMonth !== month;
        await this.generateMonth(issue);
        if (issue) issuedMonth = month;
      } catch (error) {
        this.logger.error(
          'Не удалось выпустить месячные абонементы',
          error instanceof Error ? error.stack : undefined,
        );
      }
      if (!this.stopped) {
        this.timer = setTimeout(
          () => void run(),
          3600000 - (Date.now() % 3600000),
        );
        this.timer.unref();
      }
    };
    await run();
  }
  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  tariffs(actor: Actor) {
    return this.db.tariff.findMany({
      where: actor.role === Role.ADMIN ? {} : { OR: [{trainerId: null}, trainerScope(actor)] },
      include: { group: { select: { id: true, name: true } }, trainer: {select: person} },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
    });
  }

  private issueMonth(tx: Tx, month: string, groupId: number | null = null) {
    const { gte, lt } = monthRange(month);
    return tx.$executeRaw`
      INSERT INTO "subscriptions" ("childId","tariffId","startDate","endDate","billingMonth","finalPrice")
      SELECT c.id, t.id, ${gte}::date, ${lt}::date - 1, ${gte}::date, t.price
      FROM "children" c JOIN "groups" g ON g.id = c."groupId"
      JOIN "tariffs" t ON t."groupId" = g.id AND t.type = 'MONTHLY_GROUP' AND t."isActive"
      WHERE c.status = 'ACTIVE' AND g.status = 'ACTIVE' AND (${groupId}::int IS NULL OR g.id = ${groupId}::int)
      ORDER BY c.id
      ON CONFLICT ("childId","billingMonth") DO NOTHING`;
  }

  async generateMonth(issue = true) {
    const date = today(),
      month = date.slice(0, 7);
    return this.db.$transaction(async (tx) => {
      const created = issue ? await this.issueMonth(tx, month) : 0;
      await tx.$executeRaw`UPDATE lessons SET status='COMPLETED' WHERE type='GROUP' AND status='PLANNED'
        AND ("lessonDate" + "endTime") <= CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Moscow'`;
      await tx.subscription.updateMany({
        where: { status: 'ACTIVE', endDate: { lt: asDate(date) } },
        data: { status: 'CLOSED' },
      });
      const groupsWithoutTariff = await tx.group.findMany({
        where: {
          status: 'ACTIVE',
          children: { some: { status: 'ACTIVE' } },
          tariffs: { none: { type: 'MONTHLY_GROUP', isActive: true } },
        },
        select: { id: true, name: true },
      });
      return { month, issuedOn:date, created, groupsWithoutTariff };
    });
  }

  async createTariff(actor: Actor, dto: CreateTariffDto) {
    const owner = trainerScope(actor);
    if (actor.role !== Role.ADMIN && dto.type === 'MONTHLY_GROUP')
      throw new ForbiddenException('Месячный тариф группы создаёт администратор');
    if (dto.type === TariffType.MONTHLY_GROUP && dto.lessonCount !== undefined)
      throw new BadRequestException('У месячного тарифа фиксированная стоимость без лимита занятий');
    if (dto.type === TariffType.MONTHLY_GROUP && !dto.groupId)
      throw new BadRequestException('Укажите группу для месячного тарифа');
    if (dto.type === TariffType.MONTHLY_GROUP && dto.durationDays !== undefined)
      throw new BadRequestException(
        'Месячный тариф действует календарный месяц',
      );
    return this.db
      .$transaction(async (tx) => {
        const row = await tx.tariff.create({
          data: { ...dto, ...owner, name: dto.name.trim() },
        });
        if (row.type === 'MONTHLY_GROUP' && !today().slice(0,7).endsWith('-07'))
          await this.issueMonth(tx, today().slice(0, 7), row.groupId);
        return row;
      })
      .catch(tariffError);
  }

  async updateTariff(actor: Actor, id: number, dto: UpdateTariffDto) {
    return this.db
      .$transaction(async (tx) => {
        const row = await tx.tariff.update({
          where: { id, ...trainerScope(actor) },
          data: { ...dto, name: dto.name?.trim() },
        });
        if (row.type === 'MONTHLY_GROUP' && row.isActive && !today().slice(0,7).endsWith('-07'))
          await this.issueMonth(tx, today().slice(0, 7), row.groupId);
        return row;
      })
      .catch(tariffError);
  }

  async create(actor: Actor, dto: CreateSubscriptionDto) {
    const scope = trainerScope(actor);
    if (scope.trainerId && dto.trainerId && dto.trainerId !== scope.trainerId)
      throw new ForbiddenException('Можно оформить только своё занятие');

    return this.db.$transaction(async (tx) => {
      const tariff = await tx.tariff.findUnique({
        where: { id: dto.tariffId },
      });
      if (!tariff) throw new NotFoundException('Тариф не найден');
      const trainerId = scope.trainerId ?? dto.trainerId ?? tariff.trainerId;
      if (!trainerId) throw new BadRequestException('Укажите преподавателя');
      if (tariff.trainerId && trainerId !== tariff.trainerId)
        throw new ForbiddenException('Личный тариф принадлежит другому преподавателю');
      if (!tariff.isActive || tariff.type === 'MONTHLY_GROUP')
        throw new BadRequestException(
          'Выберите действующий дополнительный или индивидуальный тариф',
        );
      const child = await tx.child.findUnique({ where: { id: dto.childId } });
      if (!child) throw new NotFoundException('Ученик не найден');
      if (
        child.status !== 'ACTIVE' ||
        (tariff.groupId && tariff.groupId !== child.groupId)
      )
        throw new BadRequestException('Тариф недоступен этому ученику');
      if (
        !(await tx.trainer.findUnique({
          where: { id: trainerId },
          select: { id: true },
        }))
      )
        throw new NotFoundException('Преподаватель не найден');
      const start = asDate(dto.startDate);
      const duration =
        tariff.durationDays ?? (tariff.type === 'ONE_TIME' ? 1 : null);
      const prescribed = duration
        ? new Date(+start + (duration - 1) * 86400000)
        : null;
      const end = dto.endDate ? asDate(dto.endDate) : prescribed;
      if (!end || end < start || (prescribed && +end !== +prescribed))
        throw new BadRequestException('Проверьте срок действия по тарифу');
      const discount = money(dto.discountAmount ?? 0);
      if (discount.gt(tariff.price))
        throw new BadRequestException('Скидка превышает стоимость тарифа');
      return tx.subscription.create({
        data: {
          childId: child.id,
          tariffId: tariff.id,
          trainerId,
          startDate: start,
          endDate: end,
          discountAmount: discount,
          finalPrice: tariff.price.minus(discount),
          status: end < asDate(today()) ? 'CLOSED' : 'ACTIVE',
        },
        include: details,
      });
    });
  }

  async list(actor: Actor, query: SubscriptionQuery, debtsOnly = false) {
    const where: Prisma.SubscriptionWhereInput = {
      ...subscriptionScope(actor),
      childId: query.childId,
      status: query.status,
      startDate: query.month ? monthRange(query.month) : undefined,
    };
    if (query.groupId)
      where.OR = [
        { tariff: { groupId: query.groupId } },
        { tariff: { groupId: null }, child: { groupId: query.groupId } },
      ];
    return this.db.$transaction(
      async (tx) => {
        const records = await tx.subscription.findMany({
          where,
          include: details,
          orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
        });
        const rows = records.map(withLessonBalance);
        if (!rows.length) return rows;
        const sums = await tx.payment.groupBy({
          by: ['subscriptionId'],
          where: { subscriptionId: { in: rows.map((r) => r.id) } },
          _sum: { amount: true },
        });
        const paidById = new Map(
          sums.map((s) => [s.subscriptionId, s._sum.amount]),
        );
        return rows
          .map((row) => {
            const paid = paidById.get(row.id) ?? money(0);
            return {
              ...row,
              paid,
              balance:
                row.status === 'CANCELLED'
                  ? money(0)
                  : row.finalPrice.minus(paid),
            };
          })
          .filter((row) => !debtsOnly || row.balance.gt(0));
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async detail(actor: Actor, id: number) {
    return this.db.$transaction(
      async (tx) => {
        const row = await tx.subscription.findFirst({
          where: { id, ...subscriptionScope(actor) },
          include: details,
        });
        if (!row) throw new NotFoundException('Абонемент не найден');
        const paid = await this.paid(tx, id);
        return {
          ...withLessonBalance(row),
          paid,
          balance:
            row.status === 'CANCELLED' ? money(0) : row.finalPrice.minus(paid),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  private async paid(tx: Tx, id: number) {
    const sum = await tx.payment.aggregate({
      where: { subscriptionId: id },
      _sum: { amount: true },
    });
    return sum._sum.amount ?? money(0);
  }

  private async locked(tx: Tx, actor: Actor, id: number) {
    await tx.$queryRaw`SELECT id FROM "subscriptions" WHERE id = ${id} FOR UPDATE`;
    const row = await tx.subscription.findFirst({ where: { id, ...subscriptionScope(actor) } });
    if (!row) throw new NotFoundException('Абонемент не найден');
    return row;
  }

  async update(actor: Actor, id: number, dto: UpdateSubscriptionDto) {
    return this.db.$transaction(async (tx) => {
      const row = await this.locked(tx, actor, id);
      const paid = await this.paid(tx, id);
      const price = row.finalPrice.plus(row.discountAmount);
      const discount =
        dto.discountAmount === undefined
          ? row.discountAmount
          : money(dto.discountAmount);
      const finalPrice = price.minus(discount);
      if (finalPrice.lt(paid))
        throw new ConflictException(
          'Итоговая стоимость меньше нуля или уже внесённой суммы',
        );
      if (
        dto.status === 'CANCELLED' &&
        (paid.gt(0) ||
          (await tx.lesson.count({
            where: { OR: [{ subscriptionId: id }, { bookings: { some: { subscriptionId: id } } }], status: { not: 'CANCELLED' } },
          })))
      ) {
        throw new ConflictException(
          'У абонемента уже есть платежи или занятия',
        );
      }
      if (dto.status === 'ACTIVE' && row.endDate < asDate(today()))
        throw new BadRequestException('Срок действия уже закончился');
      return tx.subscription.update({
        where: { id },
        data: { status: dto.status, discountAmount: discount, finalPrice },
      });
    });
  }

  async payments(actor: Actor, subscriptionId: number) {
    if (
      !(await this.db.subscription.findFirst({
        where: { id: subscriptionId, ...subscriptionScope(actor) },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Абонемент не найден');
    return this.db.payment.findMany({
      where: { subscriptionId },
      orderBy: [{ paymentDate: 'asc' }, { id: 'asc' }],
    });
  }

  async pay(actor: Actor, subscriptionId: number, dto: CreatePaymentDto) {
    return this.db.$transaction(async (tx) => {
      const row = await this.locked(tx, actor, subscriptionId);
      const amount = money(dto.amount),
        paymentDate = asDate(dto.paymentDate),
        note = dto.note?.trim() || null;
      const existing = await tx.payment.findUnique({
        where: {
          subscriptionId_requestId: {
            subscriptionId,
            requestId: dto.requestId,
          },
        },
      });
      if (existing) {
        if (
          existing.amount.eq(amount) &&
          +existing.paymentDate === +paymentDate &&
          existing.method === dto.method &&
          existing.note === note
        )
          return existing;
        throw new ConflictException(
          'Этот идентификатор уже использован для другого платежа',
        );
      }
      if (row.status === 'CANCELLED')
        throw new ConflictException('Абонемент отменён');
      const paid = await this.paid(tx, subscriptionId);
      if (paid.plus(amount).gt(row.finalPrice))
        throw new ConflictException('Сумма превышает остаток к оплате');
      return tx.payment.create({
        data: {
          subscriptionId,
          amount,
          paymentDate,
          method: dto.method,
          note,
          requestId: dto.requestId,
        },
      });
    });
  }
}
