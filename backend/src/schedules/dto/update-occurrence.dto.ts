import { PartialType, PickType } from '@nestjs/mapped-types';
import { IsDateString, IsEnum, Matches, ValidateIf } from 'class-validator';
import { LessonStatus } from '../../generated/prisma/enums';
import { CreateScheduleDto } from './create-schedule.dto';

export class UpdateOccurrenceDto extends PartialType(
  PickType(CreateScheduleDto, ['roomId', 'trainerId', 'startTime', 'endTime'] as const),
  { skipNullProperties: false },
) {
  @ValidateIf((_, value) => value !== undefined)
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  lessonDate?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(LessonStatus)
  status?: LessonStatus;
}
