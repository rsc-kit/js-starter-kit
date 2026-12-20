/**
 * Laravel's throttles, in this process's memory: one server, as the kit runs.
 * Behind several, the counts belong in a store they share, Redis or the
 * database.
 *
 * It holds at most `most` keys. Full, it forgets the window that ends first.
 * It never refuses a key it has not seen instead: making keys up is free, and
 * refusing them let a flood of made-up addresses lock every real visitor out.
 * Forgetting costs less - at worst a flooder's own count starts again - and
 * rateKey() makes the flood dear, an IPv6 visitor's whole /64 being one key.
 * Each limiter has a store of its own, so a flood of one reaches no other.
 *
 * A Map keeps the order its keys were set in, and a key's window is begun
 * again by setting it anew, so the front is always the window that ends
 * first, found without a scan.
 */
class Counters {
    private counts = new Map<string, { count: number; resetAt: number }>();

    constructor(private readonly most = 10_000) {}

    increment(key: string, windowMs: number): { count: number; resetAt: Date } {
        const now = Date.now();
        const held = this.counts.get(key);

        if (held && held.resetAt > now) {
            held.count++;

            return { count: held.count, resetAt: new Date(held.resetAt) };
        }

        this.counts.delete(key);

        // Full: forget the window that ends first, run out or not.
        if (this.counts.size >= this.most) this.counts.delete(this.counts.keys().next().value!);

        this.counts.set(key, { count: 1, resetAt: now + windowMs });

        return { count: 1, resetAt: new Date(now + windowMs) };
    }

    /** The key's count in its open window, without adding to it. */
    count(key: string): number {
        const held = this.counts.get(key);

        return held && held.resetAt > Date.now() ? held.count : 0;
    }

    reset(key: string): void {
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
        /** Count an attempt: allowed while the window holds no more than `maxAttempts`. */
        async attempt(key: string): Promise<{ allowed: boolean; remaining: number; resetAt: Date }> {
            const { count, resetAt } = store.increment(key, windowMs);

            return { allowed: count <= maxAttempts, remaining: Math.max(0, maxAttempts - count), resetAt };
        },
        async reset(key: string): Promise<void> {
            store.reset(key);
        },
        tooMany: (key: string) => store.count(key) >= maxAttempts,
    };
}

/**
 * What to count a visitor by: their address, an IPv6 one by its /64 - a
 * connection is usually given the whole block, and one visitor could
 * otherwise take a new address for every attempt. Empty with none.
 */
export function rateKey(ip: string | null): string {
    if (!ip) return '';
    if (!ip.includes(':')) return ip;

    const address = ip.split('%')[0].toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);

    if (mapped) return mapped[1];

    const [head, tail] = address.split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];

    return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** Seconds until a limit lifts, at least one. */
export function secondsUntil(resetAt: Date): number {
    return Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));
}

export const limits = {
    login: limiter(5),
    loginAccount: limiter(20, 15 * 60_000),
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
