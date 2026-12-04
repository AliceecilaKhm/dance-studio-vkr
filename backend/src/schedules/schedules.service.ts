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

const weekdaysFromSunday: Weekday[] = [
  Weekday.SUNDAY, Weekday.MONDAY, Weekday.TUESDAY, Weekday.WEDNESDAY,
  Weekday.THURSDAY, Weekday.FRIDAY, Weekday.SATURDAY,
];

const includeNames = {
  group: { select: { id: true, name: true } },
  trainer: { select: { id: true, lastName: true, firstName: true, middleName: true } },
} as const;

function presentSchedule(row: Prisma.ScheduleGetPayload<{ include: typeof includeNames }>) {
  return {
    ...row,
    startTime: row.startTime.toISOString().slice(11, 16),
    endTime: row.endTime.toISOString().slice(11, 16),
  };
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
      key: 'lesson-' + l.id, date: iso(l.lessonDate), title: l.group?.name ?? 'Индивидуальное',
      trainer: l.trainer.firstName + ' ' + l.trainer.lastName, type: l.type, status: l.status,
      startTime: l.startTime.toISOString().slice(11, 16), endTime: l.endTime.toISOString().slice(11, 16),
    }));
    const planned = slots.flatMap(slot => {
      const offset = (weekdaysFromSunday.indexOf(slot.weekday) - start.getUTCDay() + 7) % 7;
      const date = iso(new Date(+start + offset * dayMs));
      const key = slot.id + '/' + date;
      if (occupied.has(key)) return [];
      const { startTime, endTime } = presentSchedule(slot);
      return [{ key, date, startTime, endTime, title: slot.group.name,
        trainer: slot.trainer.firstName + ' ' + slot.trainer.lastName,
        type: LessonType.GROUP, status: LessonStatus.PLANNED }];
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
    if ('weekday' in row && row.weekday !== weekdaysFromSunday[originalDate.getUTCDay()]) {
      throw new NotFoundException('В расписании нет занятия на эту дату');
    }

    return {
      lessonId: lesson?.id ?? null,
      scheduleId,
      originalDate: date,
      lessonDate: lesson?.lessonDate.toISOString().slice(0, 10) ?? date,
      type: lesson?.type ?? LessonType.GROUP,
      status: lesson?.status ?? LessonStatus.PLANNED,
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

    const status = dto.status ?? card.status;
    const originalDate = new Date(date + 'T00:00:00Z');
    if (status !== LessonStatus.CANCELLED) {
      const overlap = { startTime: { lt: endTime }, endTime: { gt: startTime } };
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
          id: +originalDate === +lessonDate ? { not: scheduleId } : undefined,
          lessons: { none: { originalDate: lessonDate } },
        },
        select: { id: true },
      });
      if (saved || planned) throw new ConflictException('Группа или преподаватель заняты в это время');
    }

    const data = { trainerId, lessonDate, startTime, endTime, status };
    if (card.lessonId === null) {
      const lesson = await tx.lesson.create({
        data: { ...data, type: LessonType.GROUP, groupId: card.groupId, scheduleId, originalDate },
      });
      return lesson.id;
    }
    await tx.lesson.update({ where: { id: card.lessonId }, data });
    return card.lessonId;
  }

  occurrenceRoster(scheduleId: number, date: string, userId: number) {
    return this.prisma.$transaction(async tx => {
      const card = await this.readOccurrence(tx, scheduleId, date);
      if (card.lessonId !== null) return this.attendance.readRoster(tx, card.lessonId, userId);
      return this.attendance.previewGroup(tx, card.groupId!, card.trainerId, userId);
    }, { isolationLevel: 'RepeatableRead' });
  }

  markOccurrence(scheduleId: number, date: string, childId: number, userId: number, dto: SetAttendanceDto) {
    return this.writeSchedule(async tx => {
      const card = await this.readOccurrence(tx, scheduleId, date);
      const lessonId = card.lessonId ?? await this.saveOccurrence(tx, card, {}, userId);
      return this.attendance.saveMark(tx, lessonId, childId, userId, dto);
    }, true);
  }

  create(dto: CreateScheduleDto) {
    return this.writeSchedule(async (tx) => {
      const data = await this.validateSlot(tx, dto);
      return presentSchedule(await tx.schedule.create({ data, include: includeNames }));
    });
  }

  update(id: number, dto: UpdateScheduleDto) {
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException('Передайте хотя бы одно поле для изменения');
    }
    return this.writeSchedule(async (tx) => {
      const row = await tx.schedule.findUnique({ where: { id }, include: includeNames });
      if (!row) throw new NotFoundException('Запись расписания не найдена');
      const current = presentSchedule(row);
      const data = await this.validateSlot(tx, {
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
    const { groupId, trainerId, weekday } = slot;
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
    return { groupId, trainerId, weekday, startTime, endTime };
  }

  // Checking availability and saving must be one operation, including concurrent requests.
  private async writeSchedule<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>, retryFirstSave = false) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(operation, { isolationLevel: 'Serializable' });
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
