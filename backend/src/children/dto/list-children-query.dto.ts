import { Type } from 'class-transformer';
import { IsIn, IsEnum, IsInt, IsOptional, Max, Min, IsString } from 'class-validator';
import { ChildStatus } from '../../generated/prisma/enums';

export class ListChildrenQueryDto {
  @IsOptional() @IsIn(['asc','desc']) messengerOrder?: 'asc'|'desc';
  @IsOptional() @Type(()=>Number) @IsInt() @Min(1) messengerId?:number;
  @IsOptional() @IsString() parentName?: string;
  @IsOptional() @IsString() parentPhone?: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  groupId?: number;

  @IsOptional()
  @IsEnum(ChildStatus)
  status?: ChildStatus;

  @IsOptional()
  @IsString()
  search?: string;
}
