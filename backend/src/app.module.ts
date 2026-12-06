import { BillingModule } from './billing/billing.module';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { ConfigModule } from '@nestjs/config';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { GroupsModule } from './groups/groups.module';
import { ChildrenModule } from './children/children.module';
import { TrainersModule } from './trainers/trainers.module';
import { SchedulesModule } from './schedules/schedules.module';
import { AttendanceModule } from './attendance/attendance.module';


@Module({
  imports: [PrismaModule, ConfigModule.forRoot({isGlobal: true}), UsersModule, AuthModule, GroupsModule, ChildrenModule, TrainersModule, SchedulesModule, AttendanceModule, BillingModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
