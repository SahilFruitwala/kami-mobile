import { notifyDbChange, onDbChange } from '@/lib/db';

jest.mock('expo-sqlite', () => ({}));

describe('db change notifications', () => {
  it('only wakes listeners for the tables that changed', () => {
    const items = jest.fn();
    const outbox = jest.fn();
    const any = jest.fn();
    const offs = [onDbChange(items, ['items']), onDbChange(outbox, ['outbox']), onDbChange(any)];
    notifyDbChange(['items']);
    expect(items).toHaveBeenCalledTimes(1);
    expect(outbox).not.toHaveBeenCalled();
    expect(any).toHaveBeenCalledTimes(1);
    notifyDbChange(['outbox', 'items']);
    expect(items).toHaveBeenCalledTimes(2);
    expect(outbox).toHaveBeenCalledTimes(1);
    offs.forEach((off) => off());
    notifyDbChange(['items']);
    expect(items).toHaveBeenCalledTimes(2);
  });
});
