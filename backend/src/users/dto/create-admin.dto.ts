import { PersonName } from '../../person-name';
import { IsOptional, IsPhoneNumber, IsString, Matches } from 'class-validator';
import { CreateUserDto } from './create-user.dto';

export class CreateAdminDto extends CreateUserDto {
  @Matches(/\S/) @PersonName() firstName!: string;
  @Matches(/\S/) @PersonName() lastName!: string;
  @IsOptional() @IsString() @PersonName() middleName?: string;
  @IsPhoneNumber('RU') phone!: string;
}
