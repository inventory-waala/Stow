import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Protected } from '../../auth/protected.decorator';
import { Perm } from '../../auth/decorators/permissions.decorator';
import { CurrentUser, Tenant } from '../../auth/decorators/tenant.decorator';
import { AuthUser } from '../../auth/auth-user';
import { ImportsService } from './imports.service';
import { ImportPlanDto } from './dto/import-plan.dto';
import { ImportPreview, ImportResult } from './import.types';

/**
 * Bulk insert and update from an Excel import plan. Both routes take the same
 * body; preview writes nothing.
 */
@Controller('imports')
export class ImportsController {
  constructor(private readonly service: ImportsService) {}

  @Protected(Perm.write)
  @Post('preview')
  @HttpCode(200)
  preview(
    @Tenant() tenantId: string,
    @Body() dto: ImportPlanDto,
  ): Promise<ImportPreview> {
    return this.service.preview(tenantId, dto);
  }

  /** Writes every product that previews clean; the response says what happened to each. */
  @Protected(Perm.write)
  @Post('apply')
  @HttpCode(200)
  apply(
    @Tenant() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ImportPlanDto,
  ): Promise<ImportResult> {
    return this.service.apply(tenantId, user, dto);
  }
}
