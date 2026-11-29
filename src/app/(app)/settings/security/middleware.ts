import { requirePasswordConfirmed, requireVerified } from '@/lib/guards';

// As upstream's routes/settings.php: a verified email, and the password asked
// for again before two-factor and passkeys are shown.
export default async function middleware() {
    await requireVerified();
    await requirePasswordConfirmed();
}
