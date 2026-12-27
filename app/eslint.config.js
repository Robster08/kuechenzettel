// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');

/**
 * Schichten (docs/architektur.md, Abschnitt 2): Jede darf nur die vor ihr stehenden benutzen,
 * nie eine spätere – z. B. liest `lib` nicht aus der Datenbank.
 */
const LAYERS = ['domain', 'lib', 'db', 'sync', 'ui', 'app'];

const layerRules = LAYERS.slice(0, -1).map((layer, i) => ({
  files: [`src/${layer}/**/*.{ts,tsx}`],
  ignores: ['**/__tests__/**'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: LAYERS.slice(i + 1).map((later) => ({
          group: [`@/${later}/*`, `../${later}/*`],
          message: `„${layer}“ darf „${later}“ nicht importieren (Schichten, docs/architektur.md).`,
        })),
      },
    ],
  },
}));

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  ...layerRules,
  {
    ignores: ['dist/*', '.expo/*', 'android/*', 'ios/*', 'src/db/migrations/*'],
  },
]);
