import { config } from '@/lib/config';

/**
 * What every auth page is told, as the Laravel kit's Shared::auth() says it:
 * whether the links show, and the password rule the browser's generator
 * follows.
 */
export const authFeatures = {
    canResetPassword: true,
    canRegister: true,
    get passwordRules(): string {
        return `minlength: ${config.passwordMin};`;
    },
} as const;

/** Whether a changed email must be verified again. */
export const mustVerifyEmail = true;
