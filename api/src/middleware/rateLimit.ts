/**
 * Rate Limiting Middleware
 *
 * Implements token bucket rate limiting strategy
 * Supports per-user, per-IP, and per-endpoint limits
 */

import { Request, Response, NextFunction } from "express";

export interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds (e.g., 60000 for 1 minute)
  maxRequests: number; // Max requests per window
  keyGenerator?: (req: Request) => string; // Function to generate rate limit key
  skipSuccessfulRequests?: boolean; // Only count failed requests
  skipFailedRequests?: boolean; // Only count successful requests
  message?: string; // Custom error message
}

interface RateLimitStore {
  count: number;
  resetTime: number;
}

/**
 * Simple in-memory rate limit store
 * Note: Not suitable for distributed deployments, use Redis instead
 */
class MemoryStore {
  private store: Map<string, RateLimitStore> = new Map();

  // Cleanup old entries every 10 minutes
  constructor() {
    setInterval(() => this.cleanup(), 10 * 60 * 1000);
  }

  private cleanup() {
    const now = Date.now();
    const keysToDelete: string[] = [];

    for (const [key, value] of this.store.entries()) {
      if (value.resetTime < now) {
        keysToDelete.push(key);
      }
    }

    keysToDelete.forEach((key) => this.store.delete(key));
  }

  increment(key: string, windowMs: number): number {
    const now = Date.now();
    const entry = this.store.get(key);

    if (!entry || entry.resetTime < now) {
      // Create new entry
      this.store.set(key, {
        count: 1,
        resetTime: now + windowMs,
      });
      return 1;
    }

    // Increment existing entry
    entry.count += 1;
    return entry.count;
  }

  reset(key: string) {
    this.store.delete(key);
  }
}

const defaultStore = new MemoryStore();

/**
 * Create a rate limiting middleware
 */
export function rateLimit(config: RateLimitConfig) {
  const {
    windowMs,
    maxRequests,
    keyGenerator = (req) => req.ip || "unknown",
    skipSuccessfulRequests = false,
    skipFailedRequests = false,
    message = "Too many requests, please try again later",
  } = config;

  return (req: Request, res: Response, next: NextFunction) => {
    // Check if we should skip this request
    const shouldSkip =
      (skipSuccessfulRequests && res.statusCode < 400) ||
      (skipFailedRequests && res.statusCode >= 400);

    if (shouldSkip) {
      return next();
    }

    const key = keyGenerator(req);
    const count = defaultStore.increment(key, windowMs);

    // Set rate limit headers
    res.set("X-RateLimit-Limit", String(maxRequests));
    res.set("X-RateLimit-Remaining", String(Math.max(0, maxRequests - count)));

    if (count > maxRequests) {
      res.set("Retry-After", String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({
        message,
        code: "RATE_LIMIT_EXCEEDED",
        retryAfter: Math.ceil(windowMs / 1000),
      });
    }

    next();
  };
}

/**
 * Rate limit for authentication endpoints (login, password reset, etc.)
 * More aggressive: 5 attempts per 10 minutes
 */
export const authRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  maxRequests: 5,
  keyGenerator: (req) => {
    // Rate limit by email if provided, otherwise by IP
    const email = req.body?.email || req.query?.email;
    return email ? `auth:${email}` : `auth:${req.ip}`;
  },
  message: "Too many login attempts, please try again in 10 minutes",
});

/**
 * Rate limit for general API endpoints
 * More lenient: 100 requests per minute
 */
export const apiRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 100,
  keyGenerator: (req) => `api:${req.ip}`,
  message: "Rate limit exceeded, please slow down",
});

/**
 * Rate limit for creating resources (POST/PATCH)
 * Prevents spam: 20 requests per minute
 */
export const createResourceRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 20,
  keyGenerator: (req) => {
    const userId = (req as any).user?.userId;
    return userId ? `create:${userId}` : `create:${req.ip}`;
  },
  message: "Too many requests, please slow down",
});

/**
 * Rate limit for CSV imports
 * Prevents large bulk operations: 5 imports per hour per org
 */
export const csvImportRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 5,
  keyGenerator: (req) => {
    const orgId = req.params.orgId || (req as any).orgId;
    return `csv:${orgId}`;
  },
  message: "Too many CSV imports, please try again in 1 hour",
});

/**
 * Rate limit for Stripe webhooks
 * Less restrictive for webhooks
 */
export const webhookRateLimit = rateLimit({
  windowMs: 60 * 1000,
  maxRequests: 1000,
  keyGenerator: (req) => `webhook:${req.ip}`,
});

/**
 * Distributed rate limiting (placeholder for Redis implementation)
 * Can be used when scaling to multiple servers
 */
export interface DistributedRateLimitConfig extends RateLimitConfig {
  redisClient?: any; // Redis client instance
}

export function distributedRateLimit(config: DistributedRateLimitConfig) {
  if (!config.redisClient) {
    // Fall back to in-memory rate limiting
    console.warn(
      "No Redis client provided for distributed rate limiting, falling back to in-memory",
    );
    return rateLimit(config);
  }

  // TODO: Implement Redis-based rate limiting
  // This is a placeholder for future distributed rate limiting
  return rateLimit(config);
}
