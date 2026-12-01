import { fieldErrors } from '@rsc-kit/core/action';
import type { StandardSchemaV1 } from '@rsc-kit/core/standardSchema';
import { config } from '@/lib/config';

/**
 * Laravel's validation rules and messages, as a Standard Schema an action
 * declares with `.input()`:
 *
 *     rules({ email: ['required', 'email', 'max:255'], password: ['required'] })
 *
 * The messages are Laravel's own - "The email field must be a valid email
 * address." - so the forms read the same as they do in front of Laravel. Only
 * the rules this kit uses; a field with no rules is passed through, so a form
 * can still name it in error().
 */
type Rule = 'required' | 'email' | 'confirmed' | 'lowercase' | 'password' | `min:${number}` | `max:${number}`;

type Values<K extends string> = { [P in K]: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function label(field: string): string {
    return field.replaceAll('_', ' ');
}

function check(field: string, value: string, rule: Rule, all: Record<string, string>): string | null {
    const name = label(field);

    if (rule === 'required') {
        return value.trim() === '' ? `The ${name} field is required.` : null;
    }

    if (value === '') {
        return null;
    }

    if (rule === 'email') {
        return EMAIL.test(value) ? null : `The ${name} field must be a valid email address.`;
    }

    if (rule === 'lowercase') {
        return value === value.toLowerCase() ? null : `The ${name} field must be lowercase.`;
    }

    if (rule === 'confirmed') {
        return all[`${field}_confirmation`] === value ? null : `The ${name} field confirmation does not match.`;
    }

    // config.passwordMin, read at check time: 12 in production, 8 elsewhere.
    const [kind, size] = rule === 'password' ? ['min', String(config.passwordMin)] : rule.split(':') as ['min' | 'max', string];
    const length = Array.from(value).length;

    if (kind === 'min' && length < Number(size)) {
        return `The ${name} field must be at least ${size} characters.`;
    }

    if (kind === 'max' && length > Number(size)) {
        return `The ${name} field must not be greater than ${size} characters.`;
    }

    return null;
}

export function rules<K extends string>(
    fields: Record<K, Rule[]>,
): StandardSchemaV1<Partial<Record<K, string>>, Values<K>> {
    return {
        '~standard': {
            version: 1,
            vendor: 'rsc-kit-js-starter-kit',
            validate(input: unknown) {
                const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
                const value = {} as Record<string, string>;

                for (const field of Object.keys(fields)) {
                    const given = raw[field];
                    value[field] = typeof given === 'string' ? given : given == null ? '' : String(given as number);
                }

                const issues: { message: string; path: string[] }[] = [];

                for (const [field, list] of Object.entries(fields) as [string, Rule[]][]) {
                    for (const rule of list) {
                        const message = check(field, value[field], rule, value);

                        if (message) {
                            issues.push({ message, path: [field] });
                            break;
                        }
                    }
                }

                return issues.length ? { issues } : { value: value as Values<K> };
            },
        },
    };
}

/**
 * Check a form against rules in a plain "use server" function - one whose
 * caller wants its return value rather than an action result. A failure
 * throws the field errors, which the form shows as an action's.
 */
export async function validate<K extends string>(
    schema: StandardSchemaV1<Partial<Record<K, string>>, Values<K>>,
    form: FormData,
): Promise<Values<K>> {
    const result = await schema['~standard'].validate(Object.fromEntries(form));

    if (result.issues) {
        const errors: Record<string, string[]> = {};

        for (const issue of result.issues) {
            const key = issue.path?.[0] ?? '';
            const field = typeof key === 'object' ? String(key.key) : String(key);
            (errors[field] ??= []).push(issue.message);
        }

        fieldErrors(errors);
    }

    return result.value as Values<K>;
}
