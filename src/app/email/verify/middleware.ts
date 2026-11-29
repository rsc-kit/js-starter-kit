import { requireUnverified } from '@/lib/guards';
import { spendStatus } from '@/lib/status';

export default async function middleware() {
    await requireUnverified();
    // "A new verification link has been sent", once.
    await spendStatus();
}
