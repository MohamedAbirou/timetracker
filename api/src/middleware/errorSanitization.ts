/**
 * Error Sanitization Middleware
 *
 * Ensures all error responses are sanitized and consistent
 * Prevents exposure of internal error messages or sensitive information
 */

import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";

export interface SanitizedErrorResponse {
  message: string;
  code?: string;
  details?: Record<string, string[]>;
  requestId?: string;
}

/**
 * Format Zod validation errors into user-friendly messages
 */
export function formatValidationError(
  error: ZodError,
): Record<string, string[]> {
  const formatted: Record<string, string[]> = {};

  error.errors.forEach((err) => {
    const path = err.path.join(".");
    if (!formatted[path]) {
      formatted[path] = [];
    }
    formatted[path].push(err.message);
  });

  return formatted;
}

/**
 * Sanitize error response
 * Converts various error types into consistent, safe response objects
 */
export function sanitizeError(
  error: unknown,
  requestId?: string,
): SanitizedErrorResponse {
  if (error instanceof ZodError) {
    return {
      message: "Validation error",
      code: "VALIDATION_ERROR",
      details: formatValidationError(error),
      requestId,
    };
  }

  if (error instanceof Error) {
    // Check if this is an internal error that shouldn't be exposed
    const internalErrors = [
      "ENOTFOUND", // DNS errors
      "ECONNREFUSED", // Connection refused
      "ETIMEDOUT", // Timeout
      "ENOMEM", // Out of memory
      "EACCES", // Permission denied
      "EPERM", // Operation not permitted
    ];

    const errorName = (error as any).code || error.name;

    if (internalErrors.includes(errorName)) {
      return {
        message: "Internal server error",
        code: "INTERNAL_ERROR",
        requestId,
      };
    }

    // For application errors, return the message if it's safe
    if (
      error.message &&
      error.message.length < 200 &&
      !error.message.includes("password")
    ) {
      return {
        message: error.message,
        requestId,
      };
    }

    return {
      message: "Internal server error",
      code: "INTERNAL_ERROR",
      requestId,
    };
  }

  return {
    message: "Internal server error",
    code: "INTERNAL_ERROR",
    requestId,
  };
}

/**
 * Error sanitization middleware
 * Should be used as the last middleware to catch and sanitize all errors
 */
export function errorSanitizationMiddleware(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
) {
  const requestId =
    (req.headers["x-request-id"] as string) ||
    (req as any).id ||
    `req-${Date.now()}`;

  // Log the actual error (with details)
  console.error(
    JSON.stringify({
      level: "error",
      requestId,
      method: req.method,
      path: req.path,
      userId: (req as any).user?.userId,
      orgId: (req as any).orgId,
      error: {
        name: err.name,
        message: err.message,
        stack: err.stack,
      },
      timestamp: new Date().toISOString(),
    }),
  );

  // Send sanitized response to client
  const sanitized = sanitizeError(err, requestId);
  const statusCode = err instanceof ZodError ? 400 : 500;

  res.status(statusCode).json(sanitized);
}

/**
 * Convert errors in async route handlers to response
 * Wraps Express route handlers to catch async errors
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Validate request body against Zod schema
 * Can be used as middleware factory
 */
export function validateRequest(schema: any) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        message: "Validation error",
        code: "VALIDATION_ERROR",
        details: formatValidationError(result.error),
      });
    }

    // Attach validated data to request
    (req as any).validated = result.data;
    next();
  };
}
