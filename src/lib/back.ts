import { redirect } from '@rsc-kit/core/redirect';
import { actionPage, url } from '@rsc-kit/core/request';
import type { Route } from '@rsc-kit/core/routes';

/**
 * Laravel's back(): the page the form was posted from - the page an action
 * call names, or the url a form posted without JavaScript went to.
 */
export async function back(): Promise<never> {
    const page = actionPage()?.url ?? (await url());

    if (!page) {
        redirect('/');
    }

    const { pathname, search } = new URL(page, 'http://localhost');

    redirect((pathname + search) as Route);
}
