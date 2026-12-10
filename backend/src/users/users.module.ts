import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { TasksController } from './tasks.controller';
import { UsersController } from './users.controller';
import { PrismaModule } from '../prisma/prisma.module';


@Module({
  controllers: [UsersController, TasksController],
  providers: [UsersService],
  imports: [PrismaModule],
  exports: [UsersService],
})
export class UsersModule {}
