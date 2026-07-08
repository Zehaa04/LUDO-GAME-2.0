/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/test/**/*.test.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/test/integration/'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
  clearMocks: true,
  resetMocks: true,
  collectCoverageFrom: ['src/**/*.ts', '!src/index.ts'],
  moduleNameMapper: {
    '^@core/(.*)$': '<rootDir>/../core/$1',
    '^@prisma/client-main$': '<rootDir>/test/mocks/prisma-client-main.ts',
    '^@prisma/client-game$': '<rootDir>/test/mocks/prisma-client-game.ts',
    '^uuid$': '<rootDir>/test/mocks/uuid.ts',
  },
};
