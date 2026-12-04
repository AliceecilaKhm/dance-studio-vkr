import { PickType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { Weekday } from '../../generated/prisma/enums';

export class ScheduleQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  groupId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  trainerId?: number;

  @IsOptional()
  @IsEnum(Weekday)
  weekday?: Weekday;
}

export class ScheduleIdDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  id!: number;
}

export class ScheduleOccurrenceDto extends ScheduleIdDto {
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/, { message: 'Укажите дату в формате ГГГГ-ММ-ДД' })
  @IsDateString({ strict: true }, { message: 'Укажите существующую календарную дату' })
  date!: string;
}

export class OccurrenceAttendanceParams extends ScheduleOccurrenceDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  childId!: number;
}

export class CalendarDateDto extends PickType(ScheduleOccurrenceDto, ['date'] as const) {}
