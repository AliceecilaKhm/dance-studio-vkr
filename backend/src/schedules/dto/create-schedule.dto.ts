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

  @Matches(/^(0[89]|1\d|2[0-2]):[0-5]\d$/, {
    message: 'Начало занятия должно быть с 08:00 до 22:59',
  })
  startTime!: string;

  @Matches(/^(?:(?:0[89]|1\d|2[0-2]):[0-5]\d|23:00)$/, {
    message: 'Занятие должно закончиться до 23:00 включительно',
  })
  endTime!: string;
}
