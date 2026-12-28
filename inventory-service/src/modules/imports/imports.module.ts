import { Module } from '@nestjs/common';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import { ProductsModule } from '../products/products.module';
import { StockModule } from '../stock/stock.module';
import { JsonSchemaValidator } from '../../common/json-schema.validator';

@Module({
  imports: [ProductsModule, StockModule],
  controllers: [ImportsController],
  providers: [ImportsService, JsonSchemaValidator],
})
export class ImportsModule {}
