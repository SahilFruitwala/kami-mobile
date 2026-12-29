/**
 * Runs on EAS before every build (`eas-build-pre-install`). A store build that points at a laptop or
 * at Clerk's development instance installs fine and then can't sign anyone in, so stop it here.
 */
const { EAS_BUILD_PROFILE: profile, EXPO_PUBLIC_API_URL: api = '', EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: key = '' } = process.env;

if (profile === 'production' || profile === 'preview') {
  const problems = [];
  if (!/^https:\/\/(?!localhost|127\.|10\.|192\.168\.)/.test(api)) problems.push(`EXPO_PUBLIC_API_URL must be the public https address, got "${api}".`);
  if (!key.startsWith('pk_live_')) problems.push('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY must be the production key (pk_live_…).');
  if (problems.length) {
    console.error(`Can't make a ${profile} build:\n- ${problems.join('\n- ')}\nBoth are set in eas.json.`);
    process.exit(1);
  }
}
