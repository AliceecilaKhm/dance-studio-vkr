import { IsDateString, IsDefined, ValidateIf, IsEnum, IsInt, Matches, Max, Min } from 'class-validator';
import { Weekday } from '../../generated/prisma/enums';

export class CreateScheduleDto {
  @IsDefined({ message: 'Выберите зал для занятия' })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  roomId!: number;

  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsDateString({strict:true})
  startsOn?: string;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  groupId!: number;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  trainerId!: number;

  @IsEnum(Weekday)
  weekday!: Weekday;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'Укажите время начала в формате ЧЧ:ММ, например 09:30',
  })
  startTime!: string;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'Укажите время окончания в формате ЧЧ:ММ, например 11:00',
  })
  endTime!: string;
}
