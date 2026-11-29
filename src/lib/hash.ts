import { createHash, type HashInstance, prehash } from 'ideal-auth';

/**
 * bcrypt, at cost 12, under either runtime - the second and last place the
 * runtime decides anything.
 *
 * Bun hashes natively; Node uses bcryptjs through ideal-auth. Both write `$2b$`
 * hashes, so a database written under one verifies under the other. A password
 * over bcrypt's 72 bytes is first reduced by ideal-auth's prehash on both
 * paths: Bun would otherwise prehash it its own way, and the same password
 * would hash differently depending on which runtime saw it.
 */
const ROUNDS = 12;

function bunHash(bun: typeof Bun): HashInstance {
    return {
        make: (password) =>
            bun.password.hash(prehash(password), { algorithm: 'bcrypt', cost: ROUNDS }),
        verify: (password, digest) =>
            bun.password.verify(prehash(password), digest, 'bcrypt').catch(() => false),
    };
}

export const hash: HashInstance =
    typeof Bun === 'undefined' ? createHash({ rounds: ROUNDS }) : bunHash(Bun);

/**
 * Something to verify against when there is no user, so a login for an
 * address nobody registered takes as long as one with the wrong password.
 */
export const DUMMY_HASH = '$2b$12$p/PmZROh9JjQUdZ9bq5/GuHVjmjVOHEC3gSDUlE.D/Vb1mjV1VBw2';
