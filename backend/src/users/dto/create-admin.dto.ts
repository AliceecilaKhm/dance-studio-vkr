import { IsOptional, IsPhoneNumber, IsString, Matches } from 'class-validator';
import { CreateUserDto } from './create-user.dto';

export class CreateAdminDto extends CreateUserDto {
  @Matches(/\S/) firstName!: string;
  @Matches(/\S/) lastName!: string;
  @IsOptional() @IsString() middleName?: string;
  @IsPhoneNumber('RU') phone!: string;
}
