import { Body, ConflictException, Controller, Get, Post } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { Roles } from '../auth/roles.decorator';
import { Prisma } from '../generated/prisma/client';
import { Role } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';

class CreateRoomDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 100)
  name!: string;
}

@Controller('rooms')
export class RoomsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list() {
    return this.prisma.room.findMany({ orderBy: { name: 'asc' } });
  }

  @Post()
  @Roles(Role.ADMIN)
  async create(@Body() dto: CreateRoomDto) {
    try {
      return await this.prisma.room.create({ data: { name: dto.name } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Зал с таким названием уже есть');
      }
      throw error;
    }
  }
}
