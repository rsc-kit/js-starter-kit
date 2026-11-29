import { status as flashed } from '@/lib/status';

/** What the last action flashed for this page, such as "Your password has been reset". */
export async function AuthStatus() {
    const status = await flashed();

    if (!status) {
        return null;
    }

    return (
        <div className="mb-4 text-center text-sm font-medium text-green-600">
            {status}
        </div>
    );
}
