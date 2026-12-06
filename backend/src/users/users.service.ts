import { Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { PrismaService } from '../prisma/prisma.service';
import { BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { hash } from 'argon2';
import { Prisma } from '../generated/prisma/client';

const publicUser = { id: true, login: true, role: true, isActive: true, createdAt: true, trainerId: true } as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createUserDto: CreateUserDto) {
    const passwordHash = await hash(createUserDto.password);
    try {
      return await this.prisma.user.create({
        data: {
          login: createUserDto.login,
          passwordHash: passwordHash,
        },
        select: publicUser,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Пользователь с таким логином уже существует',
        );
      }

      throw error;
    }
  }

  async findAll() {
    return await this.prisma.user.findMany({
      select: publicUser,
    });
  }

  async findOne(id: number) {
    const user = await this.prisma.user.findUnique({
      where: {
        id: id,
      },
      select: publicUser,
    });
    if (!user) {
      throw new NotFoundException('Пользователь не найден');
    }
    return user;
  }


  async findByLogin (login: string){
    const user = await this.prisma.user.findUnique({
    where: {login: login},
    select: {
      id: true,
      login: true,
      passwordHash: true,
      role: true,
      isActive: true,
    },
  })
  return user
  }

  async update(id: number, { trainerId }: UpdateUserDto) {
    const user = await this.findOne(id);
    if (user.role !== 'TRAINER') {
      throw new BadRequestException('Карточку можно привязать только к логину преподавателя');
    }

    try {
      return await this.prisma.user.update({
        where: { id, role: 'TRAINER' },
        data: { trainerId },
        select: publicUser,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw new ConflictException('Эта карточка уже привязана к другому логину');
        if (error.code === 'P2003') throw new NotFoundException('Карточка преподавателя не найдена');
        if (error.code === 'P2025') throw new NotFoundException('Учётная запись преподавателя не найдена');
      }
      throw error;
    }
  }

  remove(id: number) {
    return `This action removes a #${id} user`;
  }
}
