import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class SetAttendanceDto {
  @IsBoolean()
  isPresent!: boolean;

  @IsOptional()
  @IsString()
  absenceReason?: string | null;
}
