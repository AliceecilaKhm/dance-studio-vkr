import { IntersectionType, PickType } from '@nestjs/mapped-types';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsIn, IsInt, Max, Min } from 'class-validator';
import { CreateScheduleDto } from './create-schedule.dto';
import { CalendarDateDto } from './schedule-query.dto';
import { UpdateOccurrenceDto } from './update-occurrence.dto';

export class CreateExtraLessonDto extends IntersectionType(CalendarDateDto, PickType(CreateScheduleDto, ['startTime','endTime'] as const)) {
  @IsIn(['INDIVIDUAL','ONE_TIME'])
  type!: 'INDIVIDUAL' | 'ONE_TIME';

  @IsArray() @ArrayNotEmpty() @ArrayUnique() @IsInt({each:true})
  @Min(1,{each:true}) @Max(2147483647,{each:true})
  subscriptionIds!: number[];
}
export class EditExtraLessonDto extends PickType(UpdateOccurrenceDto, ['lessonDate','startTime','endTime','status'] as const) {}
