import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { groupStatus } from '../schedules/group-status';
import { Prisma } from '../generated/prisma/client';
import { LessonStatus, Role } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { SetAttendanceDto } from './dto/set-attendance.dto';

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  private async checkAccess(tx: Prisma.TransactionClient, trainerId: number, userId: number) {
    const actor = await tx.user.findUnique({
      where: { id: userId },
      select: { role: true, trainerId: true, isActive: true },
    });
    if (!actor?.isActive || (actor.role !== Role.ADMIN && actor.trainerId !== trainerId)) {
      throw new ForbiddenException('Посещаемость доступна только для своего занятия');
    }
  }

  async previewGroup(tx: Prisma.TransactionClient, groupId: number, trainerId: number, userId: number) {
    await this.checkAccess(tx, trainerId, userId);
    const children = await tx.child.findMany({
      where: { groupId, status: 'ACTIVE' },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
      select: { id: true, lastName: true, firstName: true, middleName: true },
    });
    return {
      lessonId: null,
      status: LessonStatus.PLANNED,
      students: children.map(({ id, ...name }) => ({ childId: id, ...name, isPresent: null, absenceReason: null })),
    };
  }

  private async getRosterContext(tx: Prisma.TransactionClient, lessonId: number, userId: number) {
    const lesson = await tx.lesson.findUnique({
      where: { id: lessonId },
      select: {
        trainerId: true, groupId: true, status: true, type: true, lessonDate:true, endTime:true,
        subscription: { select: { childId: true } },
      },
    });
    if (!lesson) throw new NotFoundException('Занятие не найдено');

    await this.checkAccess(tx, lesson.trainerId, userId);

    // Keep existing marks accessible even after a child moves out of the group.
    const participants: Prisma.ChildWhereInput = lesson.subscription
      ? { id: lesson.subscription.childId }
      : lesson.type !== 'GROUP' ? { subscriptions: {some: {OR:[{bookings:{some:{lessonId}}},{invitations:{some:{lessonId}}}]}} }
      : { OR: [{ groupId: lesson.groupId!, status: 'ACTIVE' }, { attendance: { some: { lessonId } } }] };
    return { status: lesson.type==='GROUP' ? groupStatus(lesson.lessonDate.toISOString().slice(0,10),lesson.endTime.toISOString().slice(11,16),lesson.status) : lesson.status, participants };
  }

  async roster(lessonId: number, userId: number) {
    return this.prisma.$transaction(tx => this.readRoster(tx, lessonId, userId), { isolationLevel: 'RepeatableRead' });
  }

  async readRoster(tx: Prisma.TransactionClient, lessonId: number, userId: number) {
    const { status, participants } = await this.getRosterContext(tx, lessonId, userId);
    const children = await tx.child.findMany({
      where: participants,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
      select: {
        id: true, lastName: true, firstName: true, middleName: true,
        attendance: { where: { lessonId }, select: { isPresent: true, absenceReason: true } },
      },
    });
    return {
      lessonId,
      status,
      students: children.map(({ id, attendance, ...name }) => ({
        childId: id,
        ...name,
        isPresent: attendance[0]?.isPresent ?? null,
        absenceReason: attendance[0]?.absenceReason ?? null,
      })),
    };
  }

  async setMark(lessonId: number, childId: number, userId: number, dto: SetAttendanceDto) {
    return this.prisma.$transaction(tx => this.saveMark(tx, lessonId, childId, userId, dto));
  }

  async saveMark(tx: Prisma.TransactionClient, lessonId: number, childId: number, userId: number, dto: SetAttendanceDto) {
    const isPresent = dto.isPresent;
    const absenceReason = dto.absenceReason?.trim() || null;
    if (isPresent && absenceReason) {
      throw new BadRequestException('Причину отсутствия можно указать только для отсутствующего ученика');
    }

    // Serialize marks for this lesson with changes to its assigned trainer.
    await tx.$queryRaw`SELECT id FROM lessons WHERE id = ${lessonId} FOR UPDATE`;
    const { participants } = await this.getRosterContext(tx, lessonId, userId);
    const student = await tx.child.findFirst({
      where: { AND: [{ id: childId }, participants] },
      select: { id: true },
    });
    if (!student) throw new NotFoundException('Ученика нет в списке этого занятия');

    return tx.attendance.upsert({
      where: { lessonId_childId: { lessonId, childId } },
      create: { lessonId, childId, isPresent, absenceReason },
      update: { isPresent, absenceReason },
      select: { lessonId: true, childId: true, isPresent: true, absenceReason: true },
    });
  }
}
