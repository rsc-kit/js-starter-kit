import { defineRelations } from 'drizzle-orm';
import * as schema from './schema';

export const relations = defineRelations(schema, (r) => ({
    users: {
        passkeys: r.many.passkeys(),
    },
    passkeys: {
        user: r.one.users({ from: r.passkeys.userId, to: r.users.id }),
    },
}));
