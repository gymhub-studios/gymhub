// https://docs.expo.dev/guides/using-eslint/
const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  globalIgnores(['dist/*', '.expo/*']),
  expoConfig,
  {
    rules: {
      // NFR-06: no hardcoded user-visible strings; everything goes through i18n.
      'react/jsx-no-literals': [
        'error',
        { allowedStrings: ['·', '•', '—', '–', '/', ':', '+', '-', '×'] },
      ],
    },
  },
  {
    // Dev menu is a tester tool, but still translated; tests may use literals.
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: { 'react/jsx-no-literals': 'off' },
  },
]);
