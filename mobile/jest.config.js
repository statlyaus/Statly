/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest.setup.js'],
  roots: ['<rootDir>/src'],
  moduleNameMapper: { '^~/(.*)$': '<rootDir>/src/$1', '^@/(.*)$': '<rootDir>/../src/$1' },
  // Shared files under ../src resolve their packages here, never in the site's node_modules.
  modulePaths: ['<rootDir>/node_modules'],
};
