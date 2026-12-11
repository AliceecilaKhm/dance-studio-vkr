import { APP_PIPE } from '@nestjs/core';
import { ScheduleDateRangePipe } from '../schedule-date-range.pipe';
import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { TasksController } from './tasks.controller';
import { UsersController } from './users.controller';
import { PrismaModule } from '../prisma/prisma.module';


@Module({
  controllers: [UsersController, TasksController],
  providers: [UsersService, {provide:APP_PIPE,useClass:ScheduleDateRangePipe}],
  imports: [PrismaModule],
  exports: [UsersService],
})
export class UsersModule {}
