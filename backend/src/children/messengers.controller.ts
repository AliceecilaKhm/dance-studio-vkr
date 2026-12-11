import { Body, ConflictException, Controller, Get, Post } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { Roles } from '../auth/roles.decorator';
import { Prisma } from '../generated/prisma/client';
import { Role } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';

class CreateMessengerDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 80)
  name!: string;
}

@Controller('messengers')
export class MessengersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list() {
    return this.prisma.messenger.findMany({ orderBy: { name: 'asc' } });
  }

  @Roles(Role.ADMIN)
  @Post()
  async create(@Body() dto: CreateMessengerDto) {
    try {
      return await this.prisma.messenger.create({ data: { name: dto.name } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Такой мессенджер уже есть в списке');
      }
      throw error;
    }
  }
}
