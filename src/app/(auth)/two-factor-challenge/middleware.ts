import { requireTwoFactorChallenge } from '@/lib/guards';

// Only for someone the login sent here with a code still to give.
export default async function middleware() {
    await requireTwoFactorChallenge();
}
