import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../generated/prisma/enums';
import { CreateScheduleDto } from './dto/create-schedule.dto';
import { ScheduleIdDto, ScheduleOccurrenceDto, ScheduleQueryDto } from './dto/schedule-query.dto';
import { UpdateOccurrenceDto } from './dto/update-occurrence.dto';
import { UpdateScheduleDto } from './dto/update-schedule.dto';
import { SchedulesService } from './schedules.service';

@Controller('schedules')
export class SchedulesController {
  constructor(private readonly schedules: SchedulesService) {}

  @Get()
  list(@Query() query: ScheduleQueryDto) {
    return this.schedules.list(query);
  }

  @Get(':id')
  findOne(@Param() params: ScheduleIdDto) {
    return this.schedules.findOne(params.id);
  }

  @Get(':id/occurrences/:date')
  occurrence(@Param() params: ScheduleOccurrenceDto) {
    return this.schedules.occurrence(params.id, params.date);
  }

  @Patch(':id/occurrences/:date')
  updateOccurrence(
    @Param() params: ScheduleOccurrenceDto,
    @Body() dto: UpdateOccurrenceDto,
    @Req() request: { user: { id: number } },
  ) {
    return this.schedules.updateOccurrence(params.id, params.date, dto, request.user.id);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateScheduleDto) {
    return this.schedules.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Param() params: ScheduleIdDto, @Body() dto: UpdateScheduleDto) {
    return this.schedules.update(params.id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param() params: ScheduleIdDto) {
    return this.schedules.remove(params.id);
  }
}
