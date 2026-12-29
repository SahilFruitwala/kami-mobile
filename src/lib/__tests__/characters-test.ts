import {
  CHARACTER_IDS,
  CHARACTERS,
  characterById,
  characterForSeed,
  isCharacterId,
  resolveCharacter,
  saveCharacter,
} from '../characters';

describe('characters', () => {
  it('has eight bundled portraits', () => {
    expect(CHARACTERS.map((c) => c.id)).toEqual([...CHARACTER_IDS]);
    expect(CHARACTERS).toHaveLength(8);
    for (const c of CHARACTERS) {
      expect(c.image).toBeTruthy();
      expect(c.path).toBe(`/avatars/${c.id}.webp`);
      expect(characterById(c.id)).toBe(c);
    }
  });

  it('narrows known ids', () => {
    expect(isCharacterId('kitsune')).toBe(true);
    expect(isCharacterId('person')).toBe(false);
    expect(isCharacterId(undefined)).toBe(false);
  });

  // Expected values were produced by running the web app's characterForSeed.
  it.each([
    ['guest', 'fukuro'],
    ['dev-user', 'kitsune'],
    ['user_2abc', 'neko'],
    ['user_9zzz', 'usagi'],
    ['', 'tanuki'],
    ['user_2NNEqL2nrIRdJ194ndJqAHwEfxC', 'tanuki'],
    ['ünï-紙', 'tsuru'],
  ])('gives %j the same default as web', (seed, id) => {
    expect(characterForSeed(seed)).toBe(id);
  });
});

describe('resolveCharacter', () => {
  const user = { id: 'user_2abc', hasImage: false, unsafeMetadata: {} };
  const local = { userId: 'user_2abc', id: 'koi' } as const;

  it('prefers the account pick, then this device, then the default', () => {
    expect(resolveCharacter({ ...user, hasImage: true, unsafeMetadata: { kamiCharacterId: 'shiba' } }, local)).toBe('shiba');
    expect(resolveCharacter({ ...user, hasImage: true }, local)).toBe('koi');
    expect(resolveCharacter(user, null)).toBe('neko');
  });

  it('leaves an uploaded photo alone until they pick', () => {
    expect(resolveCharacter({ ...user, hasImage: true }, null)).toBeNull();
  });

  it('ignores unknown metadata', () => {
    expect(resolveCharacter({ ...user, unsafeMetadata: { kamiCharacterId: 'dragon' } }, null)).toBe('neko');
  });

  it("does not carry over another account's pick", () => {
    expect(resolveCharacter(user, { userId: 'user_other', id: 'koi' })).toBe('neko');
  });
});

describe('saveCharacter', () => {
  const target = () => ({ updateMetadata: jest.fn(async () => undefined), setProfileImage: jest.fn(async () => undefined) });

  it('merges only its own metadata key, then sets the image', async () => {
    const user = target();
    const load = jest.fn(async () => 'data:image/webp;base64,AAAA');
    await saveCharacter(user, 'tsuru', load);
    // updateMetadata deep-merges, so sending the one key leaves the others in place.
    expect(user.updateMetadata).toHaveBeenCalledWith({ unsafeMetadata: { kamiCharacterId: 'tsuru' } });
    expect(load).toHaveBeenCalledWith('/avatars/tsuru.webp');
    expect(user.setProfileImage).toHaveBeenCalledWith({ file: 'data:image/webp;base64,AAAA' });
  });

  it('fails without touching the profile image when the portrait cannot be loaded', async () => {
    const user = target();
    await expect(saveCharacter(user, 'tsuru', async () => null)).rejects.toThrow('avatar fetch failed');
    expect(user.updateMetadata).toHaveBeenCalled();
    expect(user.setProfileImage).not.toHaveBeenCalled();
  });
});
