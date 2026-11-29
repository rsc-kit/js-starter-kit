'use client';

import { useState } from 'react';
import { useFlash } from '@rsc-kit/core/useFlash';
import { ProfileForm } from '@/app/(app)/settings/profile/profile-form';

/**
 * The one-line status a page shows once - "We have emailed your password
 * reset link." - as Laravel's `session('status')`.
 *
 * An action leaves it with flash() from @rsc-kit/core/flash, and the browser
 * takes it after the navigation: no page reads it, so none has to wait on the
 * request for it, and nothing has to clear it on the way in. One per page -
 * a message is taken once, by whichever reader looks first.
 */
export function useStatus(): string | null {
    const [status, setStatus] = useState<string | null>(null);

    useFlash(({ message }) => setStatus(message));

    return status;
}

/** "Your password has been reset.", over the login form. */
export function StatusMessage() {
    const status = useStatus();

    if (!status) {
        return null;
    }

    return <div className="mb-4 text-center text-sm font-medium text-green-600">{status}</div>;
}

/** The verify page's note after a resend. */
export function LinkSent() {
    if (useStatus() !== 'verification-link-sent') {
        return null;
    }

    return (
        <div className="mb-4 text-center text-sm font-medium text-green-600">
            A new verification link has been sent to the email address you provided during registration.
        </div>
    );
}

/** The shared profile form, handed the status it shows after a resend. */
export function FlashedProfileForm(props: Omit<Parameters<typeof ProfileForm>[0], 'status'>) {
    return <ProfileForm {...props} status={useStatus()} />;
}
