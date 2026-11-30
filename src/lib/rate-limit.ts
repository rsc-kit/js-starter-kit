import { createRateLimiter, type RateLimitStore } from 'ideal-auth';

/**
 * Laravel's throttles, in this process's memory: one server, as the kit runs.
 * Behind several, give each limiter a store they share - ideal-auth takes any
 * RateLimitStore, Redis included.
 *
 * It holds at most `most` keys. Full, it lets the expired ones go and, when
 * every one it holds is still counting, answers a key it has not seen as over
 * the limit rather than forget one it has: making a key up is free, and a
 * flood of them evicting the oldest erased the count of whoever was being
 * limited. Each limiter has a store of its own, so a flood of one keeps
 * nobody from the others.
 *
 * A Map keeps the order its keys were set in, and a key's window is begun
 * again by setting it anew, so the front is always the window that ends
 * first: the expired ones are found there, one at a time, without a scan.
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
            for (const [oldest, entry] of this.counts) {
                if (entry.resetAt > now) break;
                this.counts.delete(oldest);
            }
        }

        if (this.counts.size >= this.most) {
            const [first] = this.counts.values();

            return { count: Number.MAX_SAFE_INTEGER, resetAt: new Date(first.resetAt) };
        }

        this.counts.set(key, { count: 1, resetAt: now + windowMs });

        return { count: 1, resetAt: new Date(now + windowMs) };
    }

    /** The key's count in its open window, without adding to it. */
    count(key: string): number {
        const held = this.counts.get(key);

        return held && held.resetAt > Date.now() ? held.count : 0;
    }

    async reset(key: string) {
        this.counts.delete(key);
    }
}

/**
 * Each with counters of its own: one being flooded leaves the rest counting.
 * `tooMany` looks without counting, for a limit that counts only what failed.
 */
export function limiter(maxAttempts: number, windowMs = 60_000) {
    const store = new Counters();

    return {
        ...createRateLimiter({ maxAttempts, windowMs, store }),
        tooMany: (key: string) => store.count(key) >= maxAttempts,
    };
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
