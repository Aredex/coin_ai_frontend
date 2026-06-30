import type { Config } from 'jest'

const config: Config = {
  // Required for projects with "type": "module" in package.json
  extensionsToTreatAsEsm: ['.ts', '.tsx'],
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '\\.(css|less|scss|sass)$': 'identity-obj-proxy',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: true,
        // Disable diagnostics to avoid TS6 compatibility issues in ts-jest
        diagnostics: false,
        tsconfig: {
          // Override settings incompatible with ts-jest compilation
          jsx: 'react-jsx',
          module: 'ESNext',
          // bundler moduleResolution is incompatible with ts-jest
          moduleResolution: 'node',
          // allowImportingTsExtensions requires noEmit — disable for ts-jest
          allowImportingTsExtensions: false,
          // verbatimModuleSyntax can cause issues with CJS interop in ts-jest
          verbatimModuleSyntax: false,
          // ts-jest needs to emit output
          noEmit: false,
          ignoreDeprecations: '6.0',
          esModuleInterop: true,
        },
      },
    ],
  },
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
}

export default config
