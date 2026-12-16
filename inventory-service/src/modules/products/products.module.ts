import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { ProductSchemaService } from './product-schema.service';
import { JsonSchemaValidator } from '../../common/json-schema.validator';
import { StockModule } from '../stock/stock.module';

@Module({
  imports: [StockModule],
  controllers: [ProductsController],
  providers: [ProductsService, ProductSchemaService, JsonSchemaValidator],
  exports: [ProductsService, ProductSchemaService],
})
export class ProductsModule {}
