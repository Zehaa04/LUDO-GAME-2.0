/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/test/integration/**/*.integration.test.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
  clearMocks: true,
  resetMocks: true,
  moduleNameMapper: {
    '^@core/(.*)$': '<rootDir>/../core/$1',
    '^@prisma/client-main$': '<rootDir>/test/integration/support/prisma-client-main.real.ts',
    '^@prisma/client-game$': '<rootDir>/test/integration/support/prisma-client-game.real.ts',
  },
};
