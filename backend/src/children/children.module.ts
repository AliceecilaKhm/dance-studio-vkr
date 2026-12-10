import { Module } from '@nestjs/common';
import { MessengersController } from './messengers.controller';
import { ChildrenController } from './children.controller';
import { ChildrenService } from './children.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ChildrenController, MessengersController],
  providers: [ChildrenService],
})
export class ChildrenModule {}