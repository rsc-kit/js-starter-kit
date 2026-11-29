import { spendStatus } from '@/lib/status';

// The form shows "A new verification link has been sent", once.
export default async function middleware() {
    await spendStatus();
}
