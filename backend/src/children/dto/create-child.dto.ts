import {
  ArrayUnique, IsArray, IsEmail, Matches, ValidateNested, IsObject,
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
  @IsOptional() @IsString() middleName?: string;
  @Matches(/\S/) lastName!: string;
  @Matches(/\S/) firstName!: string;
  @Matches(/\S/) phone!: string;
  @IsEmail() email!: string;
  @IsOptional() @IsInt() @Min(1) messengerId?: number;
}

export class CreateChildDto {
  @IsOptional() @IsString() phone?: string | null;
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
  @IsNotEmpty()
  lastName!: string;

  @IsString()
  @IsNotEmpty()
  firstName!: string;

  @IsOptional()
  @IsString()
  middleName?: string | null;

  @IsOptional()
  @IsDateString()
  birthDate?: string | null;

  @IsOptional()
  @IsInt()
  heightCm?: number | null;

  @IsOptional()
  @IsNumber()
  shoeSize?: number | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(ChildStatus)
  status?: ChildStatus;
}
