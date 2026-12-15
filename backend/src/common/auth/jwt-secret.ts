/** JWT secret from the environment. No fallback: a guessable default would let anyone forge tokens. */
export function jwtSecret(): string {
    const secret = process.env.JWT_SECRET;
    if (!secret || secret.length < 16) {
        throw new Error('JWT_SECRET must be set (at least 16 characters)');
    }
    return secret;
}
