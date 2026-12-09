const preset = require('jest-expo/jest-preset');

// MSW and its helpers ship ESM (.mjs); let Babel transform them like app code.
const transform = Object.fromEntries(
  Object.entries(preset.transform).map(([pattern, t]) => [pattern === '\\.[jt]sx?$' ? '\\.m?[jt]sx?$' : pattern, t]),
);

module.exports = {
  ...preset,
  transform,
  setupFiles: [...(preset.setupFiles ?? []), '<rootDir>/jest.env.js'],
  transformIgnorePatterns: ["node_modules/(?!(.pnpm|msw|rettime|until-async|@mswjs/.*|@open-draft/.*|strict-event-emitter|outvariant|headers-polyfill|is-node-process|(jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg))"],
  testPathIgnorePatterns: ["/node_modules/", "/.agents/"],
};
