import { createActionClient } from '@rsc-kit/core/action';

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
