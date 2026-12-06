import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req,
} from '@nestjs/common';
import { SetAttendanceDto } from '../attendance/dto/set-attendance.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../generated/prisma/enums';
import { CreateScheduleDto } from './dto/create-schedule.dto';
import { CalendarDateDto, OccurrenceAttendanceParams, ScheduleIdDto, ScheduleOccurrenceDto, ScheduleQueryDto } from './dto/schedule-query.dto';
import { UpdateOccurrenceDto } from './dto/update-occurrence.dto';
import { UpdateScheduleDto } from './dto/update-schedule.dto';
import { SchedulesService } from './schedules.service';

import { CreateExtraLessonDto, EditExtraLessonDto } from './dto/extra-lesson.dto';
import type { Actor } from '../billing/billing.service';

@Controller('schedules')
export class SchedulesController {
  constructor(private readonly schedules: SchedulesService) {}

  @Get()
  list(@Query() query: ScheduleQueryDto) {
    return this.schedules.list(query);
  }

  @Get('week/:date')
  week(@Param() params: CalendarDateDto) {
    return this.schedules.week(params.date);
  }

  @Post('extra')
  createExtra(@Body() dto: CreateExtraLessonDto, @Req() req: {user: Actor}) {
    return this.schedules.createExtra(dto, req.user);
  }

  @Get('extra/:id/participants')
  participants(@Param() params: ScheduleIdDto, @Req() req: {user: Actor}) {
    return this.schedules.participants(params.id, req.user);
  }

  @Patch('extra/:id')
  editExtra(@Param() params: ScheduleIdDto, @Body() dto: EditExtraLessonDto, @Req() req: {user: Actor}) {
    return this.schedules.editExtra(params.id, dto, req.user);
  }

  @Get(':id')
  findOne(@Param() params: ScheduleIdDto) {
    return this.schedules.findOne(params.id);
  }

  @Get(':id/occurrences/:date')
  occurrence(@Param() params: ScheduleOccurrenceDto) {
    return this.schedules.occurrence(params.id, params.date);
  }

  @Get(':id/occurrences/:date/attendance')
  occurrenceRoster(@Param() params: ScheduleOccurrenceDto, @Req() request: { user: { id: number } }) {
    return this.schedules.occurrenceRoster(params.id, params.date, request.user.id);
  }

  @Put(':id/occurrences/:date/attendance/:childId')
  markOccurrence(
    @Param() params: OccurrenceAttendanceParams,
    @Body() dto: SetAttendanceDto,
    @Req() request: { user: { id: number } },
  ) {
    return this.schedules.markOccurrence(params.id, params.date, params.childId, request.user.id, dto);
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
