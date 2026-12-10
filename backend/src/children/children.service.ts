import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateChildDto } from './dto/create-child.dto';
import { UpdateChildDto } from './dto/update-child.dto';
import { ListChildrenQueryDto } from './dto/list-children-query.dto';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class ChildrenService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateChildDto) {
    const group = await this.prisma.group.findUnique({
      where: { id: dto.groupId },
    });

    if (!group) {
      throw new NotFoundException('Группа не найдена');
    }

    const { parents = [], parentIds = [] } = dto;
    if (!parents.length && !parentIds.length) {
      throw new BadRequestException('Укажите хотя бы одного родителя');
    }
    const existing = await this.prisma.parent.count({ where: { id: { in: parentIds } } });
    if (existing !== parentIds.length) throw new NotFoundException('Родитель не найден');

    const messengerIds = [...new Set(parents.flatMap(p => p.messengerId == null ? [] : [p.messengerId]))];
    if (messengerIds.length && await this.prisma.messenger.count({ where: { id: { in: messengerIds } } }) !== messengerIds.length) {
      throw new NotFoundException('Мессенджер не найден');
    }

    return this.prisma.child.create({
      data: {
        parents: { create: [
          ...parents.map(p => ({ parent: { create: {
            lastName: p.lastName.trim(), firstName: p.firstName.trim(), phone: p.phone.trim(),
            middleName: p.middleName?.trim() || null, email: p.email.trim(),
            messengerType: p.messengerId == null ? undefined : { connect: { id: p.messengerId } },
          } } })),
          ...parentIds.map(id => ({ parent: { connect: { id } } })),
        ] },
        phone: dto.phone?.trim() || null,
        lastName: dto.lastName,
        firstName: dto.firstName,
        middleName: dto.middleName,
        birthDate: dto.birthDate
          ? new Date(dto.birthDate)
          : undefined,
        heightCm: dto.heightCm,
        shoeSize: dto.shoeSize,
        status: dto.status,
        group: {
          connect: { id: dto.groupId },
        },
      },
      include: { group: true },
    });
  }

  parentDirectory() {
    return this.prisma.parent.findMany({ orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }] });
  }

  async parents(id: number) {
    const child = await this.prisma.child.findUnique({
      where: { id }, select: { parents: { include: { parent: { include: { messengerType: true } } }, orderBy: { parentId: 'asc' } } },
    });
    if (!child) throw new NotFoundException('Ученик не найден');
    return child.parents.map(link => link.parent);
  }

  async findAll(query: ListChildrenQueryDto = {}) {
    const words = query.search?.match(/\S+/g) ?? [];
    const nameConditions = words.map((word) => {
      const literal = word.replace(/[\\%_]/g, '\\$&');
      const match = { contains: literal, mode: Prisma.QueryMode.insensitive };
      return { OR: [{ firstName: match }, { lastName: match }] };
    });

    const parentWords = query.parentName?.match(/\S+/g) ?? [];
    const phone = query.parentPhone?.trim();
    const digits = phone?.replace(/\D/g, '');
    const contacts = digits ? await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT id FROM parents WHERE strpos(regexp_replace(phone, '[^0-9]', '', 'g'), ${digits}) > 0
    ` : [];
    const parentFilter: Prisma.ParentWhereInput = {
      id: phone ? { in: contacts.map(row => row.id) } : undefined,
      AND: parentWords.map(word => {
        const match = { contains: word.replace(/[\\%_]/g, '\\$&'), mode: Prisma.QueryMode.insensitive };
        return { OR: [{ firstName: match }, { lastName: match }, { middleName: match }] };
      }),
    };
    return this.prisma.child.findMany({
      where: { groupId: query.groupId, status: query.status, AND: nameConditions,
        parents: parentWords.length || phone ? { some: { parent: parentFilter } } : undefined },
      include: { group: true },
    });
  }

  async findOne(id: number) {
    const child = await this.prisma.child.findUnique({
      where: { id },
      include: { group: true },
    });
    if (!child) {
      throw new NotFoundException('Ученик не найден');
    }
    return child;
  }

  async update(id: number, dto: UpdateChildDto) {
    const { birthDate, ...fields } = dto;
    try {
      return await this.prisma.child.update({
        where: { id },
        data: {
          ...fields,
          birthDate: typeof birthDate === 'string' ? new Date(birthDate) : birthDate,
        },
        include: { group: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') throw new NotFoundException('Ученик не найден');
        if (error.code === 'P2003') throw new NotFoundException('Группа не найдена');
      }
      throw error;
    }
  }
}
