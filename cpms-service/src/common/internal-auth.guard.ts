import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

/**
 * Service-to-service auth via a shared secret in `x-internal-key`.
 *
 * Other services in this monorepo forward the caller's own bearer token and
 * let the callee apply tenant and permission checks (see vendor-service's
 * InventoryClient). That pattern does not fit here: this service has no
 * database and no tenant model, so there is nothing for a user token to be
 * checked against.
 *
 * The secret matters. An unauthenticated send endpoint on a local port is an
 * open mail relay, reachable by anything else running on the machine, and the
 * From header makes it look like the business sent it. The service therefore
 * refuses to start without INTERNAL_API_KEY rather than defaulting to open.
 */
@Injectable()
export class InternalAuthGuard implements CanActivate {
  private readonly logger = new Logger(InternalAuthGuard.name);
  private readonly key: Buffer;

  constructor(config: ConfigService) {
    this.key = Buffer.from(config.get<string>('INTERNAL_API_KEY') ?? '', 'utf8');
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.headers['x-internal-key'];
    const provided = Buffer.from(
      Array.isArray(header) ? header[0] : (header ?? ''),
      'utf8',
    );

    // Length is compared first because timingSafeEqual throws on a mismatch;
    // the length of a shared secret is not worth protecting.
    const ok =
      provided.length === this.key.length &&
      this.key.length > 0 &&
      timingSafeEqual(provided, this.key);

    if (!ok) {
      this.logger.warn(
        `Rejected ${req.method} ${req.url} from ${req.ip}: bad or missing x-internal-key`,
      );
      throw new UnauthorizedException();
    }
    return true;
  }
}
