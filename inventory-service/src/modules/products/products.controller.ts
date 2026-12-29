import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Protected } from '../../auth/protected.decorator';
import { Perm } from '../../auth/decorators/permissions.decorator';
import { CurrentUser, Tenant } from '../../auth/decorators/tenant.decorator';
import { AuthUser } from '../../auth/auth-user';
import { ProductsService } from './products.service';
import {
  CreateBarcodeDto,
  CreateProductDto,
  ListProductsDto,
  UpdateProductDto,
} from './dto/product.dto';

// Paths are spelled out rather than taking a controller prefix, so the
// barcode routes below can sit at `/barcodes/:id` where a client that holds
// a barcode id has nothing else to go on.
@Controller()
export class ProductsController {
  constructor(private readonly service: ProductsService) {}

  @Protected(Perm.read)
  @Get('products')
  list(@Tenant() tenantId: string, @Query() query: ListProductsDto) {
    return this.service.list(tenantId, query);
  }

  // Declared before ':id' so "lookup" is never taken for a product id.
  @Protected(Perm.read)
  @Get('products/lookup')
  lookup(@Tenant() tenantId: string, @Query('barcode') barcode?: string) {
    if (!barcode) throw new BadRequestException('barcode is required');
    return this.service.lookupByBarcode(tenantId, barcode);
  }

  @Protected(Perm.read)
  @Get('products/:id')
  get(@Tenant() tenantId: string, @Param('id') id: string) {
    return this.service.get(tenantId, id);
  }

  @Protected(Perm.write)
  @Post('products')
  create(
    @Tenant() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateProductDto,
    @Headers('prefer') prefer?: string,
  ) {
    // `Prefer: return=minimal` skips re-reading the whole product.
    const minimal = /\breturn=minimal\b/i.test(prefer ?? '');
    return this.service.create(tenantId, dto, user, minimal);
  }

  @Protected(Perm.write)
  @Patch('products/:id')
  update(
    @Tenant() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.service.update(tenantId, id, dto);
  }

  @Protected(Perm.write)
  @Delete('products/:id')
  remove(@Tenant() tenantId: string, @Param('id') id: string) {
    return this.service.remove(tenantId, id);
  }

  // ── Barcodes (printed on the article) ────────────────────────────────────

  @Protected(Perm.write)
  @Post('products/:id/barcodes')
  addBarcode(
    @Tenant() tenantId: string,
    @Param('id') id: string,
    @Body() dto: CreateBarcodeDto,
  ) {
    return this.service.addBarcode(tenantId, id, dto);
  }

  @Protected(Perm.write)
  @Delete('barcodes/:id')
  removeBarcode(@Tenant() tenantId: string, @Param('id') id: string) {
    return this.service.removeBarcode(tenantId, id);
  }
}
