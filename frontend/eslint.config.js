import react from "eslint-plugin-react";
import globals from "globals";
export default [
  { ignores: ["dist/**"] },
  {
    files: ["**/*.{js,jsx}"],
    plugins: { react },
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      "no-unused-vars": "error",
      "no-undef": "error",
      "react/jsx-uses-vars": "error",
      "react/jsx-uses-react": "error",
    },
  },
];
