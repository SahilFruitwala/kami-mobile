/**
 * Real DOM for tests of the reader's page: `@jest-environment ./src/lib/testing/jsdom-env.js`.
 * jsdom comes with jest-expo, but pnpm doesn't expose it at the top level, so look it up from there.
 */
const jsdom = require(require.resolve('jest-environment-jsdom', { paths: [require.resolve('jest-expo/package.json')] }));

module.exports = class extends jsdom.default {
  async setup() {
    await super.setup();
    // Browsers have these and jsdom doesn't; Expo's URL needs them.
    Object.assign(this.global, { TextEncoder, TextDecoder });
  }
};
