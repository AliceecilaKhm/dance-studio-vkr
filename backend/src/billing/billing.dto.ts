import { CalendarDate } from '../calendar-date';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  PaymentMethod,
  SubscriptionStatus,
  TariffType,
} from '../generated/prisma/enums';

const optional = () => ValidateIf((_object, value) => value !== undefined);
const maxAmount = 9999999999.99;

export class CreateTariffDto {
  @IsString() @Matches(/\S/) @MaxLength(150) name!: string;
  @IsEnum(TariffType) type!: TariffType;
  @optional() @IsInt() @IsPositive() @Max(2147483647) groupId?: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(maxAmount) price!: number;
  @optional() @IsInt() @IsPositive() @Max(2147483647) lessonCount?: number;
  @optional() @IsInt() @IsPositive() @Max(36500) durationDays?: number;
}

// Changing a tariff's scope or duration requires a new tariff so issued plans keep their terms.
export class UpdateTariffDto {
  @optional() @IsString() @Matches(/\S/) @MaxLength(150) name?: string;
  @optional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(maxAmount)
  price?: number;
  @optional() @IsBoolean() isActive?: boolean;
}

export class CreateSubscriptionDto {
  @IsInt() @IsPositive() @Max(2147483647) childId!: number;
  @IsInt() @IsPositive() @Max(2147483647) tariffId!: number;
  @optional() @IsInt() @IsPositive() @Max(2147483647) trainerId?: number;
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @CalendarDate() @IsDateString({ strict: true })
  startDate!: string;
  @optional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @CalendarDate() @IsDateString({ strict: true })
  endDate?: string;
  @optional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(maxAmount)
  discountAmount?: number;
}

export class UpdateSubscriptionDto {
  @optional() @IsEnum(SubscriptionStatus) status?: SubscriptionStatus;
  @optional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(maxAmount)
  discountAmount?: number;
}

export class CreatePaymentDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(maxAmount)
  amount!: number;
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @CalendarDate() @IsDateString({ strict: true })
  paymentDate!: string;
  @IsEnum(PaymentMethod) method!: PaymentMethod;
  @optional() @IsString() @MaxLength(1000) note?: string;
  @IsUUID() requestId!: string;
}

export class SubscriptionQuery {
  @optional() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month?: string;
  @optional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @Max(2147483647)
  childId?: number;
  @optional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @Max(2147483647)
  groupId?: number;
  @optional() @IsEnum(SubscriptionStatus) status?: SubscriptionStatus;
}
