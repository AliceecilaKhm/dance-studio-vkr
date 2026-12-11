import { PersonName } from '../../person-name';
import { CalendarDate } from '../../calendar-date';
import {
  IsPhoneNumber, IsPositive, ArrayUnique, IsArray, IsEmail, Matches, ValidateNested, IsObject,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
} from 'class-validator';
import { ChildStatus } from '../../generated/prisma/enums';

import { Type } from 'class-transformer';

export class ParentContactDto {
  @IsOptional() @IsString() @PersonName() middleName?: string;
  @Matches(/\S/) @PersonName() lastName!: string;
  @Matches(/\S/) @PersonName() firstName!: string;
  @IsPhoneNumber('RU',{message:'Введите телефон в формате +79991234567'}) phone!: string;
  @IsEmail({}, {message:'Введите электронную почту родителя, например name@example.ru'}) email!: string;
  @IsOptional() @IsInt() @Min(1) messengerId?: number;
}

export class CreateChildDto {
  @IsOptional() @IsPhoneNumber('RU',{message:'Введите телефон в формате +79991234567'}) phone?: string | null;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray() @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => ParentContactDto)
  parents?: ParentContactDto[];

  @ValidateIf((_, value) => value !== undefined)
  @IsArray() @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true })
  parentIds?: number[];

  @IsInt()
  @Min(1)
  groupId!: number;

  @IsString()
  @Matches(/\S/)
  @PersonName() lastName!: string;

  @IsString()
  @Matches(/\S/)
  @PersonName() firstName!: string;

  @IsOptional()
  @IsString()
  @PersonName() middleName?: string | null;

  @IsOptional()
  @CalendarDate(true) @IsDateString()
  birthDate?: string | null;

  @IsOptional()
  @IsInt()
  @IsPositive({message:'Рост должен быть больше нуля'})
  heightCm?: number | null;

  @IsOptional()
  @IsNumber()
  @IsPositive({message:'Размер обуви должен быть больше нуля'})
  shoeSize?: number | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(ChildStatus)
  status?: ChildStatus;
}
