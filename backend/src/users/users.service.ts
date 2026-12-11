import { Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { PrismaService } from '../prisma/prisma.service';
import { ForbiddenException, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { Role } from '../generated/prisma/enums';
import { hash } from 'argon2';
import { Prisma } from '../generated/prisma/client';

const publicUser = { firstName:true,lastName:true,middleName:true,phone:true, id: true, login: true, role: true, isActive: true, createdAt: true, trainerId: true } as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private async manage(id: number, actorId: number, change: (tx: Prisma.TransactionClient, target: {role:Role; trainerId:number|null; isActive:boolean}) => Promise<unknown>) {
    return this.prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
      const actor = await tx.user.findUnique({where:{id:actorId}});
      const target = await tx.user.findUnique({where:{id}});
      if (!actor?.isActive || actor.role !== Role.ADMIN) throw new ForbiddenException('Требуются права администратора');
      if (!target) throw new NotFoundException('Пользователь не найден');
      if (target.login === 'studio_admin' && actor.id !== id)
        throw new ForbiddenException('Учётная запись главного администратора защищена');
      if (actor.login !== 'studio_admin' && actor.trainerId !== null && target.role === Role.ADMIN && target.trainerId === null)
        throw new ForbiddenException('Преподаватель не может менять учётную запись администратора');
      return change(tx,target);
    });
  }

  demote(id:number, actor:number) {
    return this.manage(id,actor,async (tx,target)=>{
      if (actor===id || target.role!==Role.ADMIN || target.trainerId===null) throw new BadRequestException('Снять права можно у другого преподавателя');
      return tx.user.update({where:{id},data:{role:Role.TRAINER},select:publicUser});
    });
  }

  promote(id:number, actor:number) {
    return this.manage(id,actor,async (tx,target)=>{
      if (!target.isActive || target.trainerId===null) throw new BadRequestException('Выберите активного преподавателя с привязанной карточкой');
      return tx.user.update({where:{id},data:{role:Role.ADMIN},select:publicUser});
    });
  }

  async create(createUserDto: CreateUserDto, role: Role = Role.TRAINER, profile: {firstName?:string;lastName?:string;middleName?:string;phone?:string} = {}, trainer?: Prisma.TrainerCreateWithoutUserInput, existingTrainerId?:number) {
    const passwordHash = await hash(createUserDto.password);
    try {
      return await this.prisma.user.create({
        data: {
          ...profile,
          trainer: trainer ? {create:trainer} : existingTrainerId ? {connect:{id:existingTrainerId,user:null}} : undefined,
          role,
          login: createUserDto.login,
          passwordHash: passwordHash,
        },
        select: publicUser,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw new ConflictException('Карточка недоступна для привязки');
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

  async update(id: number, { trainerId }: UpdateUserDto, actor:number) {
    return this.manage(id,actor,async (tx,user)=>{
    if (user.role !== 'TRAINER') {
      throw new BadRequestException('Карточку можно привязать только к логину преподавателя');
    }

    try {
      return await tx.user.update({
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
    });
  }

  enable(id:number,actor:number) {
    return this.manage(id,actor,tx=>tx.user.update({where:{id},data:{isActive:true},select:publicUser}));
  }

  disable(id:number,actor:number) {
    if(id===actor) throw new BadRequestException('Нельзя отключить свою учётную запись');
    return this.manage(id,actor,tx=>tx.user.update({where:{id},data:{isActive:false},select:publicUser}));
  }
}
