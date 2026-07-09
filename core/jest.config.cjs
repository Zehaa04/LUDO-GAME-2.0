module.exports = {
  preset:              "ts-jest",
  testEnvironment:     "node",
  rootDir:             ".",
  testMatch:           ["**/__tests__/**/*.test.ts"],
  moduleFileExtensions:["ts", "js"],
  collectCoverageFrom: ["models/**/*.ts", "ports/**/*.ts", "domain/**/*.ts", "bot/**/*.ts", "game.types.ts"],
  setupFilesAfterEnv:  ["<rootDir>/jest.setup.js"],
};
