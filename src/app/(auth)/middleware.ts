import { requireGuest } from '@/lib/guards';
import { spendStatus } from '@/lib/status';

export default async function middleware() {
    await requireGuest();
    // The login and forgot-password pages show what the last action flashed.
    await spendStatus();
}
