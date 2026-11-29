import Link from '@rsc-kit/core/Link';
import { currentUser } from '@/lib/auth';

const quiet =
    'inline-flex items-center rounded-full px-4 py-1.5 text-sm text-[var(--kit-ink)] transition-colors hover:bg-[var(--kit-rule)]';
const outlined =
    'inline-flex items-center rounded-full border border-[var(--kit-rule)] px-4 py-1.5 text-sm font-medium text-[var(--kit-ink)] transition-colors hover:border-[var(--kit-ink)]';

export async function WelcomeNav() {
    const user = await currentUser();

    return (
        <nav className="flex items-center gap-1.5">
            {user ? (
                <Link href="/dashboard" className={outlined}>
                    Dashboard
                </Link>
            ) : (
                <>
                    <Link href="/login" className={quiet}>
                        Log in
                    </Link>
                    <Link href="/register" className={outlined}>
                        Register
                    </Link>
                </>
            )}
        </nav>
    );
}
