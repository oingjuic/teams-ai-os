import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { ZodType, ZodTypeDef } from 'zod';
import { TenantScopeQuerySchema, UuidParamSchema } from '@teams-ai-os/shared';

/**
 * Parses data against a Zod schema and sends a standardized 400 response on failure.
 */
export function parseWithSchema<Output, Def extends ZodTypeDef, Input>(
  schema: ZodType<Output, Def, Input>,
  data: unknown,
  res: Response,
  context = 'request',
): Output | null {
  const result = schema.safeParse(data);
  if (!result.success) {
    res.status(400).json({
      error: `Invalid ${context}`,
      details: result.error.flatten(),
    });
    return null;
  }
  return result.data;
}

/**
 * Extracts and validates the tenantId from query params or the x-tenant-id header.
 */
export function requireTenantId(req: Request, res: Response): string | null {
  const rawTenantId =
    typeof req.query.tenantId === 'string'
      ? req.query.tenantId
      : req.header('x-tenant-id');

  const parsed = parseWithSchema(
    TenantScopeQuerySchema,
    { tenantId: rawTenantId },
    res,
    'tenant scope (tenantId)',
  );
  return parsed?.tenantId ?? null;
}

/**
 * Validates the `:id` route parameter as a UUID.
 */
export function requireUuidParam(req: Request, res: Response): string | null {
  const parsed = parseWithSchema(UuidParamSchema, { id: req.params.id }, res, 'route id');
  return parsed?.id ?? null;
}

/**
 * Wraps an async Express route handler and forwards rejected promises to Express error middleware.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    void fn(req, res, next).catch(next);
  };
}
