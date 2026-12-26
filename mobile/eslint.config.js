const expo = require('eslint-config-expo/flat');

module.exports = [
  ...expo,
  { ignores: ['node_modules/**', 'dist/**', '.expo/**', 'ios/**', 'android/**'] },
  { files: ['jest.setup.js'], languageOptions: { globals: { jest: 'readonly' } } },
  { files: ['scripts/**'], languageOptions: { globals: { Buffer: 'readonly' } } },
  {
    rules: {
      // `~/` and `@/` are resolved by TypeScript and Metro, which already fail on a wrong path.
      'import/no-unresolved': 'off',
    },
  },
];
