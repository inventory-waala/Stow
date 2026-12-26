import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ExpensesService } from './expenses.service';
import { Protected } from '../../auth/protected.decorator';
import { Perm } from '../../auth/decorators/permissions.decorator';
import { CurrentUser, Tenant } from '../../auth/decorators/tenant.decorator';
import { AuthUser } from '../../auth/auth-user';
import {
  CreateExpenseDto,
  ListExpensesDto,
  UpdateExpenseDto,
} from './dto/expense.dto';

@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Protected(Perm.read)
  @Get()
  list(@Tenant() tenantId: string, @Query() query: ListExpensesDto) {
    return this.expenses.list(tenantId, query);
  }

  /** Before :id, or 'categories' would be read as an expense id. */
  @Protected(Perm.read)
  @Get('categories')
  categories(@Tenant() tenantId: string) {
    return this.expenses.categories(tenantId);
  }

  @Protected(Perm.read)
  @Get(':id')
  get(@Tenant() tenantId: string, @Param('id') id: string) {
    return this.expenses.get(tenantId, id);
  }

  @Protected(Perm.write)
  @Post()
  create(
    @Tenant() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateExpenseDto,
  ) {
    return this.expenses.create(tenantId, user?.id, dto);
  }

  @Protected(Perm.write)
  @Patch(':id')
  update(
    @Tenant() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateExpenseDto,
  ) {
    return this.expenses.update(tenantId, id, dto);
  }

  @Protected(Perm.admin)
  @Delete(':id')
  remove(@Tenant() tenantId: string, @Param('id') id: string) {
    return this.expenses.remove(tenantId, id);
  }
}
