import { afterEach, expect, test } from 'bun:test';
import { rules } from '@/lib/validation';

const schema = rules({ password: ['required', 'password'] });
const check = (password: string) => schema['~standard'].validate({ password }) as { issues?: { message: string }[] };
const before = process.env.APP_ENV;

afterEach(() => {
    if (before === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = before;
});

test('a password is at least 12 characters in production, and with APP_ENV unset', () => {
    for (const env of ['production', undefined]) {
        if (env === undefined) delete process.env.APP_ENV;
        else process.env.APP_ENV = env;

        expect(check('elevenchars')?.issues?.[0]?.message).toBe('The password field must be at least 12 characters.');
        expect(check('twelve chars').issues).toBeUndefined();
    }
});

test('anywhere else, 8 will do', () => {
    process.env.APP_ENV = 'local';

    expect(check('seven..').issues?.[0]?.message).toBe('The password field must be at least 8 characters.');
    expect(check('eight...').issues).toBeUndefined();
});
