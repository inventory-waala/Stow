import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsJsonObject } from '../../../common/json.decorator';
import { ProductStatus } from '../../../../generated/prisma/client';
import { CreateBarcodeDto } from '../../products/dto/product.dto';

/**
 * The body of `POST /imports/preview` and `POST /imports/apply`: the parts of
 * an Excel import plan that inventory acts on. The plan's contract is in
 * `docs/excel-import-prompt.md`; pricing, review rows and notes stay with the
 * client (pricing belongs to billing), so they are not accepted here and the
 * global `forbidNonWhitelisted` pipe rejects them.
 *
 * Everything is referenced by the keys a person can see — category slug,
 * variant type key, location code — and resolved by the service.
 */

const NON_NEGATIVE = /^\d{1,14}(\.\d{1,4})?$/;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;

export const MAX_IMPORT_PRODUCTS = 500;

export class ImportStockDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  location_code: string;

  @IsString()
  @Matches(NON_NEGATIVE, {
    message: 'quantity must be a non-negative decimal with up to 4 places',
  })
  quantity: string;

  @IsOptional()
  @IsString()
  @Matches(NON_NEGATIVE, {
    message: 'reorder_at must be a non-negative decimal with up to 4 places',
  })
  reorder_at?: string | null;
}

export class ImportSizeDto {
  /** The axis value ("M", "500 ml"); omit or "Default" for a single-unit variant. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  label?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  sku?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  unit?: string | null;

  @IsOptional()
  @IsInt()
  sort?: number | null;

  @IsOptional()
  @IsJsonObject()
  attributes?: Record<string, unknown> | null;

  /**
   * Quantity on hand per location. A new size gets it as an IN movement; an
   * existing size has its stock set to it (an ADJUST to the counted figure).
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ImportStockDto)
  opening_stock?: ImportStockDto[] | null;
}

export class ImportVariantDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  variant_type_key?: string | null;

  /** Kept in the variant's metadata until vendor-service can resolve it. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  supplier_name?: string | null;

  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus | null;

  @IsOptional()
  @IsJsonObject()
  attributes?: Record<string, unknown> | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ImportSizeDto)
  sizes?: ImportSizeDto[] | null;
}

export class ImportProductDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  /** The match key: a product whose code already exists is updated, not created. */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  code?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string | null;

  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  category_slug?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  tags?: string[] | null;

  @IsOptional()
  @IsJsonObject()
  attributes?: Record<string, unknown> | null;

  /**
   * The codes printed on this article. They identify the product, not one of
   * its sizes, so a sheet's barcode column belongs here however the rows are
   * laid out.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CreateBarcodeDto)
  barcodes?: CreateBarcodeDto[] | null;

  /** Spreadsheet rows this product came from, for tracing it back. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2000)
  @IsInt({ each: true })
  source_rows?: number[] | null;

  @IsArray()
  @ArrayMinSize(1, { message: 'A product needs at least one variant' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ImportVariantDto)
  variants: ImportVariantDto[];
}

export class ImportCategoryDto {
  @IsString()
  @MaxLength(64)
  @Matches(SLUG, { message: 'slug must be lowercase letters, digits or -' })
  slug: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  parent_slug?: string | null;

  @IsOptional()
  @IsJsonObject()
  attributes?: Record<string, unknown> | null;
}

export class ImportPlanDto {
  /**
   * Chosen by the client and sent again on retry. Stock posted by an import
   * is keyed on it, and a product without a code that this import already
   * created is found again instead of being created twice.
   */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9._:-]+$/, {
    message: 'import_id may hold letters, digits and . _ : -',
  })
  import_id?: string;

  /** Shown in movement reasons and kept on each product's metadata. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  file?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ImportCategoryDto)
  categories?: ImportCategoryDto[] | null;

  @IsArray()
  @ArrayMinSize(1, { message: 'The import has no products' })
  @ArrayMaxSize(MAX_IMPORT_PRODUCTS)
  @ValidateNested({ each: true })
  @Type(() => ImportProductDto)
  products: ImportProductDto[];
}
