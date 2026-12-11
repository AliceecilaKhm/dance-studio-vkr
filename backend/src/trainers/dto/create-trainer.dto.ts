import { PersonName } from '../../person-name';
import { CalendarDate } from '../../calendar-date';
import {
  IsString,
  Matches,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsPhoneNumber,
} from 'class-validator';

export class CreateTrainerDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @CalendarDate(true) @IsDateString({ strict: true })
  birthDate?: string | null;

@Matches(/\S/)
@IsNotEmpty({ message: 'Введите фамилию' })
@IsString()
@PersonName() lastName!: string;

@Matches(/\S/)
@IsNotEmpty({ message: 'Введите имя' })
@IsString()
@PersonName() firstName!: string;

@IsOptional()
@IsString()
@PersonName() middleName?: string;

@IsPhoneNumber('RU', {
  message: 'Введите корректный номер телефона',
})
phone!: string;

@Matches(/\S/)
@IsNotEmpty({ message: 'Введите специализацию' })
@IsString()
specialization!: string

}
