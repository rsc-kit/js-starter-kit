import { createRateLimiter, MemoryRateLimitStore } from 'ideal-auth';

/**
 * Laravel's throttles, in this process's memory: one server, as the kit runs.
 * Behind several, give each limiter a store they share - ideal-auth takes any
 * RateLimitStore, Redis included.
 */
const store = new MemoryRateLimitStore();

export function limiter(maxAttempts: number, windowMs = 60_000) {
    return createRateLimiter({ maxAttempts, windowMs, store });
}

/** Seconds until a limit lifts, at least one. */
export function secondsUntil(resetAt: Date): number {
    return Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));
}

export const limits = {
    login: limiter(5),
    twoFactor: limiter(5),
    resetLink: limiter(1),
    verification: limiter(6),
    passwordUpdate: limiter(6),
    passkeyLogin: limiter(10),
    passkeyDestroy: limiter(10),
};
