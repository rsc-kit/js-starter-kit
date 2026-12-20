import { createActionClient } from '@rsc-kit/core/action';
import { requireGuest, requirePasswordConfirmed, requireUser, requireVerified } from './guards';

/**
 * Every form's action goes through this: a failure nobody planned for reaches
 * the browser as "Something went wrong." and the server's output in full.
 */
export const action = createActionClient({
    onError(error) {
        console.error(error);

        return 'Something went wrong.';
    },
});

/*
 * The route middleware Fortify's actions sit behind, as action middleware:
 * an action says which it needs by the client it is built from, and the
 * handler gets the user it checked in `ctx`. Each check redirects when it
 * fails, as the middleware.ts beside a page does.
 */

/** `guest` */
export const guest = action.use(async ({ next }) => {
    await requireGuest();

    return next();
});

/** `auth` */
export const authed = action.use(async ({ next }) => next({ ctx: { user: await requireUser() } }));

/** `auth`, `verified` */
export const verified = action.use(async ({ next }) => next({ ctx: { user: await requireVerified() } }));

/** `auth`, `password.confirm` */
export const confirmed = action.use(async ({ next }) => next({ ctx: { user: await requirePasswordConfirmed() } }));
