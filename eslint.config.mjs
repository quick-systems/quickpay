import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

// eslint-config-next ships a native flat config from v16 on, so the FlatCompat
// wrapper this file used to need is gone.
const eslintConfig = [
  ...nextCoreWebVitals,
  {
    ignores: [".next/**", "node_modules/**"],
  },
];

export default eslintConfig;
