import { createRateLimiter, type RateLimitStore } from 'ideal-auth';

/**
 * Laravel's throttles, in this process's memory: one server, as the kit runs.
 * Behind several, give each limiter a store they share - ideal-auth takes any
 * RateLimitStore, Redis included.
 *
 * Full, it forgets its oldest key and counts the new one. ideal-auth's own
 * memory store answers a new key as over the limit once it holds ten
 * thousand, and one store was behind every limiter here: ten thousand
 * sign-in attempts under made-up addresses, and nobody could sign in,
 * confirm a code or ask for a reset until the minute was out.
 */
class Counters implements RateLimitStore {
    private counts = new Map<string, { count: number; resetAt: number }>();

    constructor(private readonly most = 10_000) {}

    async increment(key: string, windowMs: number) {
        const now = Date.now();
        const held = this.counts.get(key);

        if (held && held.resetAt > now) {
            held.count++;

            return { count: held.count, resetAt: new Date(held.resetAt) };
        }

        this.counts.delete(key);

        if (this.counts.size >= this.most) {
            for (const [other, entry] of this.counts) if (entry.resetAt <= now) this.counts.delete(other);
        }

        // A Map keeps the order its keys were set in: the first is the oldest.
        if (this.counts.size >= this.most) this.counts.delete(this.counts.keys().next().value!);

        this.counts.set(key, { count: 1, resetAt: now + windowMs });

        return { count: 1, resetAt: new Date(now + windowMs) };
    }

    async reset(key: string) {
        this.counts.delete(key);
    }
}

/** Each with counters of its own: one being flooded leaves the rest counting. */
export function limiter(maxAttempts: number, windowMs = 60_000) {
    return createRateLimiter({ maxAttempts, windowMs, store: new Counters() });
}

/** Seconds until a limit lifts, at least one. */
export function secondsUntil(resetAt: Date): number {
    return Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));
}

export const limits = {
    login: limiter(5),
    twoFactor: limiter(5),
    resetLink: limiter(1),
    resetRequests: limiter(6),
    verification: limiter(6),
    passwordUpdate: limiter(6),
    passkeyLogin: limiter(10),
    passkeyDestroy: limiter(10),
    passwordConfirm: limiter(6),
    accountDelete: limiter(6),
};
