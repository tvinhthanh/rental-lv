import type { Config } from 'jest';

/** Unit tests only: services are built with in-memory mocks, no DB / Redis / network. */
const config: Config = {
    rootDir: '.',
    roots: ['<rootDir>/test', '<rootDir>/src'],
    testRegex: '.*\\.spec\\.ts$',
    moduleFileExtensions: ['ts', 'js', 'json'],
    transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/test/tsconfig.json' }] },
    moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
    testEnvironment: 'node',
    clearMocks: true,
};

export default config;
