import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'drizzle/**',
      'data/**',
      'create-formal-verification-skill/**',
    ],
  },
  {
    rules: {
      // Aturan React Compiler baru di eslint-config-next 16 diturunkan ke warn agar tidak memaksa refactor UI existing
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/refs': 'warn',
    },
  },
];

export default eslintConfig;
