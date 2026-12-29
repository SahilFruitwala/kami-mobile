import { redirectSystemPath } from '@/app/+native-intent';
import { dropInvite, inviteFromPath, usePendingInvite } from '@/lib/shelf-invite';

const CODE = '0123456789ABCDEF';
const kept = () => usePendingInvite.getState().invite;

beforeEach(dropInvite);

describe('invite links that open the app', () => {
  it('are recognised however the address is written', () => {
    for (const path of [
      `https://kami.test/shelves/join#${CODE}`,
      `kamimobile://shelves/join#${CODE}`,
      `kamimobile:///shelves/join/#${CODE}`,
      `exp://10.0.0.2:8081/--/shelves/join?x=1#${CODE}`,
      `/shelves/join#${CODE}`,
      `shelves/join#${CODE.toLowerCase()}`,
    ])
      expect(inviteFromPath(path)).toEqual({ code: CODE, bad: false });
  });
  it('without a code ask for one; a code cut short is said to be broken', () => {
    expect(inviteFromPath('kamimobile://shelves/join')).toEqual({ code: null, bad: false });
    expect(inviteFromPath('https://kami.test/shelves/join#0123-TRUNC')).toEqual({ code: null, bad: true });
  });
  it('are not found inside other addresses', () => {
    for (const path of ['/shelves/movies/1', 'kamimobile://expo-sharing', `/save?url=https://kami.test/shelves/join#${CODE}`, '/bookshelves/join', '/shelves/joined'])
      expect(inviteFromPath(path)).toBeNull();
  });
});

describe('opening the app from an address', () => {
  it('keeps an invite for after sign-in, and its code out of the route', () => {
    expect(redirectSystemPath({ path: `kamimobile://shelves/join#${CODE}`, initial: true })).toBe('/');
    expect(kept()).toEqual({ code: CODE, bad: false });
  });
  it('stays put when the app is already open: the invite screen is pushed on top', () => {
    expect(redirectSystemPath({ path: `https://kami.test/shelves/join#${CODE}`, initial: false })).toBeNull();
    expect(kept()?.code).toBe(CODE);
  });
  it('a broken link replaces a kept invite, so it never opens some other shelf', () => {
    redirectSystemPath({ path: `/shelves/join#${CODE}`, initial: false });
    redirectSystemPath({ path: '/shelves/join#NOPE', initial: false });
    expect(kept()).toEqual({ code: null, bad: true });
  });
  it('leaves everything else alone', () => {
    expect(redirectSystemPath({ path: 'kamimobile://expo-sharing', initial: true })).toBe('/share');
    expect(redirectSystemPath({ path: '/shelves/movies/1', initial: false })).toBe('/shelves/movies/1');
    expect(kept()).toBeNull();
  });
});
