import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { AttendanceService } from '../attendance/attendance.service';
import { SetAttendanceDto } from '../attendance/dto/set-attendance.dto';
import { LessonStatus, LessonType, Role, Weekday } from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateScheduleDto } from './dto/create-schedule.dto';
import { ScheduleQueryDto } from './dto/schedule-query.dto';
import { UpdateOccurrenceDto } from './dto/update-occurrence.dto';
import { UpdateScheduleDto } from './dto/update-schedule.dto';

import type { Actor } from '../billing/billing.service';
import { CreateExtraLessonDto, EditExtraLessonDto } from './dto/extra-lesson.dto';

import { randomUUID } from 'node:crypto';

import { groupStatus } from './group-status';
const weekdaysFromSunday: Weekday[] = [
  Weekday.SUNDAY, Weekday.MONDAY, Weekday.TUESDAY, Weekday.WEDNESDAY,
  Weekday.THURSDAY, Weekday.FRIDAY, Weekday.SATURDAY,
];

const includeNames = {
  room: { select: { name: true } },
  group: { select: { id: true, name: true } },
  trainer: { select: { id: true, lastName: true, firstName: true, middleName: true } },
} as const;

function presentSchedule(row: Prisma.ScheduleGetPayload<{ include: typeof includeNames }>) {
  return {
    ...row,
    roomName: row.room?.name ?? null,
    startTime: row.startTime.toISOString().slice(11, 16),
    endTime: row.endTime.toISOString().slice(11, 16),
  };
}

const roomBooking = { room: { select: { name: true } }, startTime: true, endTime: true } as const;
function roomConflict(booking: {room: {name: string} | null; startTime: Date; endTime: Date}, when: string) {
  const clock = (date: Date) => date.toISOString().slice(11,16);
  return new ConflictException(`Зал «${booking.room?.name}» занят с ${clock(booking.startTime)} до ${clock(booking.endTime)} · ${when}`);
}
function localDate(date: Date) {
  return date.toLocaleDateString('ru-RU', { timeZone: 'UTC' });
}

function selectedRoom(roomId: number | null | undefined): number {
  if (roomId == null) throw new BadRequestException('Выберите зал для занятия');
  return roomId;
}

function isWriteConflict(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
    return true;
  }
  // The PostgreSQL adapter can report a serialization failure directly at COMMIT.
  const cause = error instanceof Error ? error.cause : undefined;
  return typeof cause === 'object' && cause !== null &&
    'kind' in cause && cause.kind === 'TransactionWriteConflict';
}

@Injectable()
export class SchedulesService {
  constructor(private readonly prisma: PrismaService, private readonly attendance: AttendanceService) {}

  async list({ groupId, trainerId, weekday }: ScheduleQueryDto) {
    const rows = await this.prisma.schedule.findMany({
      where: { groupId, trainerId, weekday },
      orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }, { id: 'asc' }],
      include: includeNames,
    });
    return rows.map(presentSchedule);
  }

  async week(date: string) {
    const start = new Date(date + 'T00:00:00Z');
    const dayMs = 86400000;
    const end = new Date(+start + 7 * dayMs);
    const range = { gte: start, lt: end };
    const [slots, lessons] = await this.prisma.$transaction([
      this.prisma.schedule.findMany({ include: includeNames }),
      this.prisma.lesson.findMany({
        where: { OR: [{ lessonDate: range }, { originalDate: range }] }, include: includeNames,
      }),
    ], { isolationLevel: 'RepeatableRead' });
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const occupied = new Set(lessons.filter(l => l.scheduleId && l.originalDate)
      .map(l => l.scheduleId + '/' + iso(l.originalDate!)));
    const saved = lessons.filter(l => l.lessonDate >= start && l.lessonDate < end).map(l => ({
      key: 'lesson-' + l.id, date: iso(l.lessonDate), title: l.group?.name ?? (l.type === 'ONE_TIME' ? 'Дополнительное занятие' : 'Индивидуальное'),
      roomId: l.roomId, roomName: l.room?.name ?? null,
      scheduleId: l.scheduleId, originalDate: l.originalDate ? iso(l.originalDate) : null, trainerId: l.trainerId,
      trainer: l.trainer.firstName + ' ' + l.trainer.lastName, type: l.type, status: l.type === 'GROUP' ? groupStatus(iso(l.lessonDate),l.endTime.toISOString().slice(11,16),l.status) : l.status,
      startTime: l.startTime.toISOString().slice(11, 16), endTime: l.endTime.toISOString().slice(11, 16),
    }));
    const planned = slots.flatMap(slot => {
      const offset = (weekdaysFromSunday.indexOf(slot.weekday) - start.getUTCDay() + 7) % 7;
      const date = iso(new Date(+start + offset * dayMs));
      const key = slot.id + '/' + date;
      if ((date < iso(slot.startsOn)) || occupied.has(key)) return [];
      const { startTime, endTime } = presentSchedule(slot);
      return [{ key, date, startTime, endTime, title: slot.group.name,
        roomId: slot.roomId, roomName: slot.room?.name ?? null, trainerId: slot.trainerId,
        trainer: slot.trainer.firstName + ' ' + slot.trainer.lastName,
        type: LessonType.GROUP, status: groupStatus(date,endTime) }];
    });
    return [...planned, ...saved];
  }

  async findOne(id: number) {
    const row = await this.prisma.schedule.findUnique({ where: { id }, include: includeNames });
    if (!row) throw new NotFoundException('Запись расписания не найдена');
    return presentSchedule(row);
  }

  async occurrence(scheduleId: number, date: string) {
    return this.readOccurrence(this.prisma, scheduleId, date);
  }

  private async readOccurrence(db: Prisma.TransactionClient, scheduleId: number, date: string) {
    const originalDate = new Date(date + 'T00:00:00Z');
    const lesson = await db.lesson.findUnique({
      where: { scheduleId_originalDate: { scheduleId, originalDate } },
      include: includeNames,
    });

    const row = lesson ?? await db.schedule.findUnique({
      where: { id: scheduleId },
      include: includeNames,
    });
    if (!row) throw new NotFoundException('Запись расписания не найдена');
    if ('weekday' in row && (row.weekday !== weekdaysFromSunday[originalDate.getUTCDay()] || (row.startsOn && originalDate < row.startsOn))) {
      throw new NotFoundException('В расписании нет занятия на эту дату');
    }

    return {
      lessonId: lesson?.id ?? null,
      scheduleId,
      originalDate: date,
      lessonDate: lesson?.lessonDate.toISOString().slice(0, 10) ?? date,
      type: lesson?.type ?? LessonType.GROUP,
      status: groupStatus(lesson?.lessonDate.toISOString().slice(0,10) ?? date,row.endTime.toISOString().slice(11,16),lesson?.status),
      roomId: row.roomId,
      roomName: row.room?.name ?? null,
      groupId: row.groupId,
      group: row.group,
      trainerId: row.trainerId,
      trainer: row.trainer,
      startTime: row.startTime.toISOString().slice(11, 16),
      endTime: row.endTime.toISOString().slice(11, 16),
    };
  }

  async updateOccurrence(scheduleId: number, date: string, dto: UpdateOccurrenceDto, userId: number) {
    if (Object.values(dto).every(value => value === undefined)) {
      throw new BadRequestException('Передайте хотя бы одно изменение занятия');
    }

    return this.writeSchedule(async tx => {
      const card = await this.readOccurrence(tx, scheduleId, date);
      await this.saveOccurrence(tx, card, dto, userId);
      return this.readOccurrence(tx, scheduleId, date);
    }, true);
  }

  private async saveOccurrence(
    tx: Prisma.TransactionClient,
    card: Awaited<ReturnType<SchedulesService['readOccurrence']>>,
    dto: UpdateOccurrenceDto,
    userId: number,
  ) {
    const { scheduleId, originalDate: date } = card;
    const actor = await tx.user.findUnique({
      where: { id: userId },
      select: { role: true, trainerId: true, isActive: true },
    });
    if (!actor?.isActive || (actor.role !== Role.ADMIN && actor.trainerId !== card.trainerId)) {
      throw new ForbiddenException('Редактировать можно только своё занятие');
    }

    const trainerId = dto.trainerId ?? card.trainerId;
    if (trainerId !== card.trainerId &&
        !await tx.trainer.findUnique({ where: { id: trainerId }, select: { id: true } })) {
      throw new NotFoundException('Преподаватель не найден');
    }
    const lessonDate = new Date((dto.lessonDate ?? card.lessonDate) + 'T00:00:00Z');
    const startTime = new Date('1970-01-01T' + (dto.startTime ?? card.startTime) + ':00Z');
    const endTime = new Date('1970-01-01T' + (dto.endTime ?? card.endTime) + ':00Z');
    if (startTime >= endTime) throw new BadRequestException('Окончание должно быть позже начала');

    const roomId = selectedRoom(dto.roomId === undefined ? card.roomId : dto.roomId);
    await this.requireRoom(tx, roomId);
    const status = groupStatus(lessonDate.toISOString().slice(0,10),endTime.toISOString().slice(11,16),dto.status ?? (card.status === 'CANCELLED' ? 'CANCELLED' : 'PLANNED'));
    const originalDate = new Date(date + 'T00:00:00Z');
    if (status !== LessonStatus.CANCELLED) {
      const overlap = { startTime: { lt: endTime }, endTime: { gt: startTime } };
      await this.checkRoomDate(tx, roomId, lessonDate, startTime, endTime, card.lessonId, +originalDate === +lessonDate ? scheduleId : undefined);
      const resources = { OR: [{ groupId: card.groupId }, { trainerId }] };
      const saved = await tx.lesson.findFirst({
        where: {
          ...overlap, ...resources, lessonDate, status: { not: LessonStatus.CANCELLED },
          id: card.lessonId === null ? undefined : { not: card.lessonId },
        },
        select: { id: true },
      });
      // A materialized occurrence replaces its weekly slot, including moves and cancellations.
      const planned = await tx.schedule.findFirst({
        where: {
          ...overlap, OR: [{ groupId: card.groupId! }, { trainerId }],
          weekday: weekdaysFromSunday[lessonDate.getUTCDay()],
          startsOn:{lte:lessonDate},
          id: +originalDate === +lessonDate ? { not: scheduleId } : undefined,
          lessons: { none: { originalDate: lessonDate } },
        },
        select: { id: true },
      });
      if (saved || planned) throw new ConflictException('Группа или преподаватель заняты в это время');
    }

    const data = { roomId, trainerId, lessonDate, startTime, endTime, status };
    const lesson = card.lessonId === null ? await tx.lesson.create({
        data: { ...data, type: LessonType.GROUP, groupId: card.groupId, scheduleId, originalDate },
      }) : await tx.lesson.update({ where: { id: card.lessonId }, data });
    return lesson.id;
  }

  occurrenceRoster(scheduleId: number, date: string, userId: number) {
    return this.prisma.$transaction(async tx => {
      const card = await this.readOccurrence(tx, scheduleId, date);
      if (card.lessonId !== null) return this.attendance.readRoster(tx, card.lessonId, userId);
      return {...await this.attendance.previewGroup(tx, card.groupId!, card.trainerId, userId),status:card.status};
    }, { isolationLevel: 'RepeatableRead' });
  }

  markOccurrence(scheduleId: number, date: string, childId: number, userId: number, dto: SetAttendanceDto) {
    return this.writeSchedule(async tx => {
      const card = await this.readOccurrence(tx, scheduleId, date);
      const lessonId = card.lessonId ?? await this.saveOccurrence(tx, card, {}, userId);
      return this.attendance.saveMark(tx, lessonId, childId, userId, dto);
    }, true);
  }

  private async requireRoom(tx: Prisma.TransactionClient, roomId: number) {
    if (!await tx.room.findUnique({ where: { id: roomId }, select: { id: true } })) {
      throw new NotFoundException('Зал не найден');
    }
  }

  private async checkRoomDate(
    tx: Prisma.TransactionClient, roomId: number, date: Date,
    start: Date, end: Date, lessonId?: number | null, originalSlotId?: number,
  ) {
    const overlap = { roomId, startTime: { lt: end }, endTime: { gt: start } };
    const saved = await tx.lesson.findFirst({
      where: { ...overlap, lessonDate: date, status: { not: 'CANCELLED' },
        id: lessonId ? { not: lessonId } : undefined },
      select: roomBooking,
    });
    const planned = await tx.schedule.findFirst({
      where: { ...overlap, weekday: weekdaysFromSunday[date.getUTCDay()], startsOn: { lte: date },
        id: originalSlotId ? { not: originalSlotId } : undefined,
        lessons: { none: { originalDate: date } } },
      select: roomBooking,
    });
    const booking = saved ?? planned;
    if (booking) throw roomConflict(booking, localDate(date));
  }

  private async checkExtraTime(tx: Prisma.TransactionClient, trainerId: number, date: Date, start: Date, end: Date, id?: number) {
    if (start >= end) throw new BadRequestException('Окончание должно быть позже начала');
    const overlap = { trainerId, startTime: {lt: end}, endTime: {gt: start} };
    const saved = await tx.lesson.findFirst({where: {...overlap, lessonDate: date, status: {not:'CANCELLED'}, id: id ? {not:id} : undefined}});
    const planned = await tx.schedule.findFirst({where: {...overlap, weekday: weekdaysFromSunday[date.getUTCDay()], startsOn:{lte:date}, lessons: {none: {originalDate: date}}}});
    if (saved || planned) throw new ConflictException('Преподаватель занят в это время');
  }

  private async extraPlans(tx: Prisma.TransactionClient, ids: number[], actor: Actor, type: 'INDIVIDUAL'|'ONE_TIME', date: Date, existingId?: number) {
    if (!ids.length || (type === 'INDIVIDUAL' && ids.length !== 1))
      throw new BadRequestException('Для индивидуального занятия выберите одного ученика');
    await tx.$queryRaw(Prisma.sql`SELECT id FROM subscriptions WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`);
    const plans = await tx.subscription.findMany({where:{id:{in:ids}}, include:{
      tariff:true, child:{select:{status:true}}, _count:{select:{bookings:{where:{
        lessonId: existingId ? {not:existingId} : undefined, lesson:{status:{not:'CANCELLED'}}
      }}}}
    }});
    if (plans.length !== ids.length) throw new NotFoundException('Абонемент не найден');
    const trainerId = plans[0].trainerId;
    if (!trainerId || plans.some(p => p.trainerId !== trainerId) || (actor.role !== Role.ADMIN && trainerId !== actor.trainerId))
      throw new ForbiddenException('Выберите абонементы одного преподавателя, доступные вашему логину');
    if (new Set(plans.map(p=>p.childId)).size !== plans.length)
      throw new BadRequestException('Выберите один абонемент на каждого ученика');
    for (const p of plans) {
      if (p.tariff.type !== type || p.status === 'CANCELLED' || (!existingId && (p.status !== 'ACTIVE' || p.child.status !== 'ACTIVE')) || date < p.startDate || date > p.endDate)
        throw new ConflictException('Проверьте тип, срок действия и статус абонемента');
      if (p.tariff.lessonCount !== null && p._count.bookings >= p.tariff.lessonCount)
        throw new ConflictException('Все занятия этого абонемента уже проведены или запланированы');
    }
    return trainerId;
  }

  createExtra(dto: CreateExtraLessonDto, actor: Actor) {
    return this.writeSchedule(async tx => {
      const lessonDate = new Date(dto.date + 'T00:00:00Z');
      const startTime = new Date('1970-01-01T' + dto.startTime + ':00Z');
      const endTime = new Date('1970-01-01T' + dto.endTime + ':00Z');
      const trainerId = await this.extraPlans(tx, dto.subscriptionIds, actor, dto.type, lessonDate);
      await this.requireRoom(tx, dto.roomId);
      await this.checkRoomDate(tx, dto.roomId, lessonDate, startTime, endTime);
      await this.checkExtraTime(tx, trainerId, lessonDate, startTime, endTime);
      const until = dto.repeatUntil ? new Date(dto.repeatUntil+'T00:00:00Z') : lessonDate;
      if (until < lessonDate || +until - +lessonDate > 366*86400000)
        throw new BadRequestException('Выберите окончание серии в пределах года от начала');
      const seriesId = dto.repeatUntil ? randomUUID() : null;
      const first = await tx.lesson.create({data:{roomId: dto.roomId, seriesId,lessonDate, startTime, endTime, trainerId, type:dto.type,
        subscriptionId:dto.type === 'INDIVIDUAL' ? dto.subscriptionIds[0] : null,
        bookings:{create:dto.subscriptionIds.map(subscriptionId=>({subscriptionId}))}
      }});
      const week = 7 * 86400000;
      for (let time = +lessonDate + week; time <= +until; time += week) {
        const date = new Date(time);
        await this.checkRoomDate(tx, dto.roomId, date, startTime, endTime);
        await this.checkExtraTime(tx,trainerId,date,startTime,endTime);
        await tx.lesson.create({data:{roomId: dto.roomId, seriesId,lessonDate:date,startTime,endTime,trainerId,type:dto.type,
          invitations:{create:dto.subscriptionIds.map(sourceId=>({sourceId}))}
        }});
      }
      return first;
    });
  }

  async participants(id: number, actor: Actor) {
    const lesson = await this.prisma.lesson.findUnique({where:{id},include:{bookings:{select:{subscriptionId:true}},invitations:{select:{sourceId:true}}}});
    if (!lesson || lesson.type === 'GROUP') throw new NotFoundException('Дополнительное занятие не найдено');
    if (actor.role !== Role.ADMIN && lesson.trainerId !== actor.trainerId)
      throw new ForbiddenException('Состав доступен преподавателю занятия');
    return lesson.bookings.length ? lesson.bookings.map(b => b.subscriptionId) : lesson.invitations.map(i=>i.sourceId);
  }

  editExtra(id: number, dto: EditExtraLessonDto, actor: Actor) {
    return this.writeSchedule(async tx => {
      const lesson = await tx.lesson.findUnique({where:{id},include:{bookings:true,invitations:{include:{source:true}}}});
      if (!lesson || lesson.type === 'GROUP') throw new NotFoundException('Дополнительное занятие не найдено');
      if (actor.role !== Role.ADMIN && actor.trainerId !== lesson.trainerId)
        throw new ForbiddenException('Можно изменить только своё занятие');
      const lessonDate = dto.lessonDate ? new Date(dto.lessonDate + 'T00:00:00Z') : lesson.lessonDate;
      const startTime = dto.startTime ? new Date('1970-01-01T'+dto.startTime+':00Z') : lesson.startTime;
      const endTime = dto.endTime ? new Date('1970-01-01T'+dto.endTime+':00Z') : lesson.endTime;
      if (startTime >= endTime) throw new BadRequestException('Окончание должно быть позже начала');
      const roomId = selectedRoom(dto.roomId === undefined ? lesson.roomId : dto.roomId);
      await this.requireRoom(tx, roomId);
      const status = dto.status ?? lesson.status;
      let ids = dto.subscriptionIds ?? lesson.bookings.map(b=>b.subscriptionId);
      if (dto.subscriptionIds && (status !== 'PLANNED' || lesson.status !== 'PLANNED'))
        throw new ConflictException('Состав можно менять у запланированного занятия');
      const pending = lesson.invitations.length > 0 && !lesson.bookings.length;
      if (pending && !dto.subscriptionIds && status === 'COMPLETED') {
        ids = [];
        for (const {source} of lesson.invitations) {
          const candidates = await tx.subscription.findMany({where:{childId:source.childId,trainerId:lesson.trainerId,
            tariff:{type:lesson.type},status:{not:'CANCELLED'},startDate:{lte:lessonDate},endDate:{gte:lessonDate}},
            include:{tariff:true,_count:{select:{bookings:{where:{lesson:{status:{not:'CANCELLED'}}}}}}},
            orderBy:[{endDate:'asc'},{id:'asc'}]});
          const chosen = candidates.find(p=>p.tariff.lessonCount===null || p.tariff.lessonCount>p._count.bookings);
          if (!chosen) throw new ConflictException('Для проведения нужен подходящий абонемент ученика №'+source.childId+' на дату занятия');
          ids.push(chosen.id);
        }
      }
      if (dto.subscriptionIds && lesson.type === 'INDIVIDUAL' && ids.length !== 1)
        throw new BadRequestException('Выберите одного ученика для индивидуального занятия');
      if (pending && dto.subscriptionIds) {
        const sources = await tx.subscription.findMany({where:{id:{in:ids}},include:{tariff:true,child:true}});
        const retained = new Set(lesson.invitations.map(i=>i.sourceId));
        if (sources.length !== ids.length || new Set(sources.map(p=>p.childId)).size !== ids.length ||
          sources.some(p=>p.trainerId!==lesson.trainerId || p.tariff.type!==lesson.type || (!retained.has(p.id) &&
            (p.status!=='ACTIVE' || p.child.status!=='ACTIVE' || p.startDate>lessonDate || p.endDate<lessonDate))))
          throw new BadRequestException('Проверьте выбранных участников и срок абонемента');
      }
      if (status !== 'CANCELLED' && (!pending || status==='COMPLETED')) {
        const trainer = await this.extraPlans(tx, ids, actor, lesson.type, lessonDate, id);
        if (trainer !== lesson.trainerId) throw new ConflictException('Выберите абонементы преподавателя занятия');
      }
      if (status !== 'CANCELLED') {
        await this.checkRoomDate(tx, roomId, lessonDate, startTime, endTime, id);
        await this.checkExtraTime(tx, lesson.trainerId, lessonDate, startTime, endTime, id);
      }
      if (dto.subscriptionIds) {
        const plans = await tx.subscription.findMany({where:{id:{in:ids}},select:{id:true,childId:true,status:true,child:{select:{status:true}}}});
        const previous = new Set([...lesson.bookings.map(b=>b.subscriptionId),...lesson.invitations.map(i=>i.sourceId)]);
        if (plans.some(p => !previous.has(p.id) && (p.status!=='ACTIVE' || p.child.status!=='ACTIVE')))
          throw new ConflictException('У нового участника должен быть действующий абонемент');
        if (await tx.attendance.count({where:{lessonId:id,childId:{notIn:plans.map(p=>p.childId)}}}))
          throw new ConflictException('У удаляемого участника уже есть отметка посещаемости');
        if (pending) {
          await tx.lessonInvitation.deleteMany({where:{lessonId:id}});
          await tx.lessonInvitation.createMany({data:ids.map(sourceId=>({lessonId:id,sourceId}))});
        }
      }
      if ((dto.subscriptionIds && !pending) || (pending && status==='COMPLETED')) {
        await tx.lessonBooking.deleteMany({where:{lessonId:id,subscriptionId:{notIn:ids}}});
        await tx.lessonBooking.createMany({data:ids.map(subscriptionId=>({lessonId:id,subscriptionId})),skipDuplicates:true});
      }
      if (pending && status === 'COMPLETED') await tx.lessonInvitation.deleteMany({where:{lessonId:id}});
      return tx.lesson.update({where:{id},data:{roomId,lessonDate,startTime,endTime,status,subscriptionId:lesson.type==='INDIVIDUAL' && ((dto.subscriptionIds && !pending) || (pending && status==='COMPLETED')) ? ids[0] : undefined}});
    });
  }

  create(dto: CreateScheduleDto) {
    return this.writeSchedule(async (tx) => {
      const data = await this.validateSlot(tx, dto);
      const startsOn = new Date((dto.startsOn ?? new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date())) + 'T00:00:00Z');
      return presentSchedule(await tx.schedule.create({ data:{...data, startsOn}, include: includeNames }));
    });
  }

  update(id: number, dto: UpdateScheduleDto) {
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException('Передайте хотя бы одно поле для изменения');
    }
    return this.writeSchedule(async (tx) => {
      const row = await tx.schedule.findUnique({ where: { id }, include: includeNames });
      if (!row) throw new NotFoundException('Запись расписания не найдена');
      if (dto.startsOn !== undefined && dto.startsOn !== row.startsOn.toISOString().slice(0,10)) throw new BadRequestException('Дату начала существующего расписания нельзя изменить');
      const current = presentSchedule(row);
      const data = await this.validateSlot(tx, {
        roomId: selectedRoom(dto.roomId === undefined ? current.roomId : dto.roomId),
        startsOn: current.startsOn.toISOString().slice(0, 10),
        groupId: dto.groupId ?? current.groupId,
        trainerId: dto.trainerId ?? current.trainerId,
        weekday: dto.weekday ?? current.weekday,
        startTime: dto.startTime ?? current.startTime,
        endTime: dto.endTime ?? current.endTime,
      }, id);
      return presentSchedule(await tx.schedule.update({ where: { id }, data, include: includeNames }));
    });
  }

  async remove(id: number) {
    const { count } = await this.prisma.schedule.deleteMany({ where: { id } });
    if (!count) throw new NotFoundException('Запись расписания не найдена');
  }

  private async validateSlot(tx: Prisma.TransactionClient, slot: CreateScheduleDto, id?: number) {
    const { groupId, trainerId, weekday, roomId } = slot;
    await this.requireRoom(tx, roomId);
    if (slot.startTime >= slot.endTime) {
      throw new BadRequestException('Окончание должно быть позже начала в тот же день');
    }
    const assignment = await tx.groupTrainer.findUnique({
      where: { groupId_trainerId: { groupId, trainerId } },
    });
    if (!assignment) {
      if (!await tx.group.findUnique({ where: { id: groupId }, select: { id: true } })) {
        throw new NotFoundException('Группа не найдена');
      }
      if (!await tx.trainer.findUnique({ where: { id: trainerId }, select: { id: true } })) {
        throw new NotFoundException('Преподаватель не найден');
      }
      throw new ConflictException('Преподаватель не назначен этой группе');
    }

    // Prisma represents PostgreSQL TIME as a Date; use UTC for a stable time of day.
    const startTime = new Date('1970-01-01T' + slot.startTime + ':00Z');
    const endTime = new Date('1970-01-01T' + slot.endTime + ':00Z');
    const conflict = await tx.schedule.findFirst({
      where: {
        weekday,
        id: id === undefined ? undefined : { not: id },
        OR: [{ groupId }, { trainerId }],
        startTime: { lt: endTime },
        endTime: { gt: startTime },
      },
      select: { groupId: true },
    });
    if (conflict) {
      throw new ConflictException(conflict.groupId === groupId
        ? 'У группы уже есть занятие в это время'
        : 'Преподаватель ведёт другое занятие в это время');
    }
    const lower = new Date((slot.startsOn ?? new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date()))+'T00:00:00Z');
    if (roomId != null) {
      const overlap = { roomId, startTime: { lt: endTime }, endTime: { gt: startTime } };
      const weekly = await tx.schedule.findFirst({
        where: { ...overlap, weekday, id: id ? { not: id } : undefined }, select: { ...roomBooking, startsOn: true },
      });
      if (weekly) {
        const from = new Date(Math.max(+lower, +weekly.startsOn));
        from.setUTCDate(from.getUTCDate() + (weekdaysFromSunday.indexOf(weekday) - from.getUTCDay() + 7) % 7);
        throw roomConflict(weekly, 'еженедельно с ' + localDate(from));
      }
      const datedRooms = await tx.lesson.findMany({
        where: { ...overlap, lessonDate: { gte: lower }, status: { not: 'CANCELLED' } },
        select: { ...roomBooking, lessonDate: true },
      });
      const dates = datedRooms.map(row => row.lessonDate).filter(date => weekdaysFromSunday[date.getUTCDay()] === weekday);
      // A saved occurrence replaces this weekly row on its original date, even after cancellation or a move.
      const exceptions = id && dates.length ? await tx.lesson.findMany({
        where: { scheduleId: id, originalDate: { in: dates } }, select: { originalDate: true },
      }) : [];
      const replaced = new Set(exceptions.map(row => row.originalDate!.getTime()));
      const collision = datedRooms.find(row => weekdaysFromSunday[row.lessonDate.getUTCDay()] === weekday && !replaced.has(+row.lessonDate));
      if (collision) throw roomConflict(collision, localDate(collision.lessonDate));
    }
    const dated = await tx.lesson.findMany({where:{type:{not:'GROUP'},trainerId,status:{not:'CANCELLED'},
      lessonDate:{gte:lower},startTime:{lt:endTime},endTime:{gt:startTime}},select:{lessonDate:true}});
    if (dated.some(row=>weekdaysFromSunday[row.lessonDate.getUTCDay()]===weekday))
      throw new ConflictException('У преподавателя в это время есть дополнительное занятие');
    return { roomId, groupId, trainerId, weekday, startTime, endTime };
  }

  // Checking availability and saving must be one operation, including concurrent requests.
  private async writeSchedule<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>, retryFirstSave = false) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(operation, { isolationLevel: 'Serializable', timeout: 30000 });
      } catch (error) {
        const concurrentFirstSave = retryFirstSave &&
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (!isWriteConflict(error) && !concurrentFirstSave) {
          throw error;
        }
        if (attempt === 3) {
          throw new ConflictException('Расписание одновременно изменилось, повторите запрос');
        }
      }
    }
  }
}
