module.exports = {
    root: true,
    env: { browser: true, es2022: true },
    extends: ['eslint:recommended'],
    parserOptions: { ecmaFeatures: { jsx: true }, sourceType: 'module', ecmaVersion: 'latest' },
    plugins: ['react', 'react-hooks'],
    ignorePatterns: ['dist/', 'coverage/'],
    rules: {
        'react/jsx-uses-react': 'error',
        'react/jsx-uses-vars': 'error',
        'react/jsx-no-undef': 'error',
        'react/jsx-no-duplicate-props': 'error',
        'react-hooks/rules-of-hooks': 'error',
    },
    overrides: [
        { files: ['*.config.js'], env: { node: true } },
        {
            files: ['**/*.test.{js,jsx}', 'src/setupTests.js'],
            env: { node: true, jest: true },
            // Transaction mocks use explicit retry loops.
            rules: { 'no-constant-condition': ['error', { checkLoops: false }] },
        },
    ],
};
