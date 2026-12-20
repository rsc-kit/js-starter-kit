import { redirect } from '@rsc-kit/core/redirect';
import { url } from '@rsc-kit/core/request';
import type { Route } from '@rsc-kit/core/routes';

/**
 * Laravel's back(): the page the form was posted from. An action is posted to
 * its page's own url, so that is the request's url.
 */
export async function back(): Promise<never> {
    const page = await url();

    if (!page) {
        redirect('/');
    }

    const { pathname, search } = new URL(page, 'http://localhost');

    redirect((pathname + search) as Route);
}
