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
  @IsDateString({ strict: true })
  birthDate?: string | null;

@IsNotEmpty({ message: 'Введите фамилию' })
@IsString()
lastName!: string;

@IsNotEmpty({ message: 'Введите имя' })
@IsString()
firstName!: string;

@IsOptional()
@IsString()
middleName?: string;

@IsPhoneNumber('RU', {
  message: 'Введите корректный номер телефона',
})
phone!: string;

@IsNotEmpty({ message: 'Введите специализацию' })
@IsString()
specialization!: string

}
