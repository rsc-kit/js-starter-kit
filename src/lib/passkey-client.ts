import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';

/**
 * WebAuthn in the browser, against the kit's passkey routes: each GETs
 * `{ options }`, hands them to the authenticator, and POSTs what it answered.
 * The routes are the kit's own rather than Better Auth's /api/auth ones so its
 * checks stay in front - the password confirmation before a passkey is added,
 * the sign-in's rate limit - and the answer's `{ message }` is what is shown.
 */
type Routes = { options: string; submit: string };

const unsupported = 'Passkeys are not supported in this browser.';

export const passkeysSupported = (): boolean => typeof window !== 'undefined' && browserSupportsWebAuthn();

async function ask<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await fetch(url, {
        credentials: 'same-origin',
        ...init,
        headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
    });

    if (!response.ok) {
        const answer: unknown = await response.json().catch(() => null);
        const message =
            answer && typeof answer === 'object' && 'message' in answer && typeof answer.message === 'string'
                ? answer.message
                : `Request failed with status ${response.status}`;

        throw new Error(message);
    }

    return (await response.json()) as T;
}

/** The browser's refusals, said as a person would read them. */
function said(error: unknown): Error {
    if (!(error instanceof Error)) {
        return new Error('An unknown error occurred.');
    }

    if ('code' in error && error.code === 'ERROR_INVALID_DOMAIN') {
        return new Error(`Passkeys can't be used on ${location.hostname}. For local development, use localhost.`);
    }

    switch (error.name) {
        case 'NotAllowedError':
            return new Error('The passkey operation was cancelled.');
        case 'InvalidStateError':
            return new Error('This device is already registered as a passkey.');
        case 'NotSupportedError':
            return new Error(unsupported);
        default:
            return error;
    }
}

/** Add a passkey for the signed-in user, under `name`. */
export async function registerPasskey(
    name: string,
    routes: Routes = { options: '/user/passkeys/options', submit: '/user/passkeys' },
): Promise<void> {
    if (!passkeysSupported()) throw new Error(unsupported);

    try {
        const { options } = await ask<{ options: Parameters<typeof startRegistration>[0]['optionsJSON'] }>(routes.options);
        const credential = await startRegistration({ optionsJSON: options });

        await ask(routes.submit, { method: 'POST', body: JSON.stringify({ name, credential }) });
    } catch (error) {
        throw said(error);
    }
}

/** Sign in, or confirm it is you, with a passkey: the answer names where to go next. */
export async function verifyPasskey(
    routes: Routes = { options: '/passkeys/login/options', submit: '/passkeys/login' },
): Promise<{ redirect?: string }> {
    if (!passkeysSupported()) throw new Error(unsupported);

    try {
        const { options } = await ask<{ options: Parameters<typeof startAuthentication>[0]['optionsJSON'] }>(routes.options);
        const credential = await startAuthentication({ optionsJSON: options });

        return await ask<{ redirect?: string }>(routes.submit, { method: 'POST', body: JSON.stringify({ credential }) });
    } catch (error) {
        throw said(error);
    }
}
