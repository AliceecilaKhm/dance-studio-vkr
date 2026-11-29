import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { AttendanceService } from './attendance.service';
import { SetAttendanceDto } from './dto/set-attendance.dto';

class LessonParams {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  lessonId!: number;
}

class AttendanceParams extends LessonParams {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  childId!: number;
}

@Controller('lessons/:lessonId/attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get()
  roster(@Param() params: LessonParams, @Req() request: { user: { id: number } }) {
    return this.attendance.roster(params.lessonId, request.user.id);
  }

  @Put(':childId')
  setMark(
    @Param() params: AttendanceParams,
    @Body() dto: SetAttendanceDto,
    @Req() request: { user: { id: number } },
  ) {
    return this.attendance.setMark(params.lessonId, params.childId, request.user.id, dto);
  }
}
