import { AttendanceModule } from '../attendance/attendance.module';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { RoomsController } from './rooms.controller';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';

@Module({
  imports: [PrismaModule, AttendanceModule],
  controllers: [SchedulesController, RoomsController],
  providers: [SchedulesService],
})
export class SchedulesModule {}
