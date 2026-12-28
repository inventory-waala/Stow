import {
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { PaymentMethod } from '../../../../generated/prisma/client';

/** Up to 14 integer digits and 4 decimals, the shape of Decimal(18, 4). */
const DECIMAL = /^\d{1,14}(\.\d{1,4})?$/;
const DECIMAL_MSG = { message: 'must be a number with up to 4 decimals' };

export class CreateExpenseDto {
  /** Date only or a full timestamp; the time of day is not significant. */
  @IsISO8601()
  expense_date: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  category: string;

  /**
   * The pre-tax figure. Required, because an expense with no amount is not a
   * record of anything; the tax columns below are what stay optional.
   */
  @IsString()
  @Matches(DECIMAL, DECIMAL_MSG)
  amount: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL, DECIMAL_MSG)
  cgst?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL, DECIMAL_MSG)
  sgst?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL, DECIMAL_MSG)
  igst?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  payment_method?: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference_no?: string;

  /** Must be a supplier of this tenant; the service checks before writing. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  supplier_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string;
}

/**
 * Every field optional, so a correction can send just the one that changed.
 * `total_amount` is absent here as it is on create: it is derived, never sent.
 */
export class UpdateExpenseDto extends CreateExpenseDto {
  @IsOptional()
  @IsISO8601()
  declare expense_date: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  declare category: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL, DECIMAL_MSG)
  declare amount: string;
}

export class ListExpensesDto extends PaginationDto {
  /** Matches category, description or reference number. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  payment_method?: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  supplier?: string;

  /** Inclusive bounds on expense_date. */
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL, DECIMAL_MSG)
  min_amount?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL, DECIMAL_MSG)
  max_amount?: string;
}
