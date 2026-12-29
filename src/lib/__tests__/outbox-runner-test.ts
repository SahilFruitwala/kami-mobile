import { ApiError, NetworkError } from '@/lib/api/client';
import { libraryApi } from '@/lib/api/library';
import * as outbox from '@/lib/db/outbox';
import { flushOutbox } from '@/lib/sync/outbox-runner';

jest.mock('@/lib/api/client', () => ({ ...jest.requireActual('@/lib/api/client'), API_URL: 'https://kami.test' }));
jest.mock('@/lib/api/library', () => ({
  libraryApi: { items: { patch: jest.fn(), remove: jest.fn(), upsert: jest.fn() }, folders: { add: jest.fn(), rename: jest.fn(), remove: jest.fn() } },
}));
jest.mock('@/lib/db/items', () => ({}));
jest.mock('@/lib/db/outbox', () => ({ claimNext: jest.fn(), doneSending: jest.fn(), removeOp: jest.fn(), recordFailure: jest.fn() }));
jest.mock('expo-network', () => ({ getNetworkStateAsync: async () => ({ isConnected: true }) }));

const db = jest.mocked(outbox);
const api = jest.mocked(libraryApi);

/** Serve these rows in order; a row stays at the head of the queue until removed or recorded. */
function queue(rows: outbox.OutboxRow[]) {
  const pending = [...rows];
  db.claimNext.mockImplementation(async () => pending[0] ?? null);
  db.removeOp.mockImplementation(async (seq) => {
    pending.splice(pending.findIndex((r) => r.seq === seq), 1);
  });
  db.recordFailure.mockImplementation(async (seq) => {
    const row = pending.find((r) => r.seq === seq)!;
    row.attempts += 1;
    if (row.attempts >= 5) pending.splice(pending.indexOf(row), 1);
  });
  return pending;
}

const patch = (seq: number, attempts = 0): outbox.OutboxRow => ({
  seq,
  op: { kind: 'item.patch', itemId: `i${seq}`, patch: { archived: true } },
  attempts,
  lastError: null,
  failed: false,
  createdAt: 0,
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

describe('outbox runner', () => {
  it('sends queued writes in order and removes each one', async () => {
    const pending = queue([patch(1), patch(2)]);
    api.items.patch.mockResolvedValue(null);
    await flushOutbox();
    expect(api.items.patch.mock.calls.map((c) => c[0])).toEqual(['i1', 'i2']);
    expect(pending).toHaveLength(0);
  });

  it('drops a write whose target is already gone (404) and carries on', async () => {
    const pending = queue([patch(1), patch(2)]);
    api.items.patch.mockRejectedValueOnce(new ApiError(404, 'Not found')).mockResolvedValue(null);
    await flushOutbox();
    expect(pending).toHaveLength(0);
    expect(db.recordFailure).not.toHaveBeenCalled();
  });

  it('keeps later writes queued behind a server error', async () => {
    const pending = queue([patch(1), patch(2)]);
    api.items.patch.mockRejectedValue(new ApiError(500, 'Boom'));
    await flushOutbox();
    expect(db.recordFailure).toHaveBeenCalledWith(1, 'Boom', 5);
    expect(api.items.patch).toHaveBeenCalledTimes(1);
    expect(pending.map((r) => r.seq)).toEqual([1, 2]);
  });

  it('moves on once a write has used up its attempts', async () => {
    const pending = queue([patch(1, 4), patch(2)]);
    api.items.patch.mockRejectedValueOnce(new ApiError(400, 'Rejected')).mockResolvedValue(null);
    await flushOutbox();
    expect(pending).toHaveLength(0);
    expect(api.items.patch).toHaveBeenCalledTimes(2);
  });

  it('stops without counting a failure when offline, rate limited or signed out', async () => {
    for (const err of [new NetworkError(), new ApiError(429, 'Slow down', 30), new ApiError(401, 'Unauthorized')]) {
      jest.clearAllMocks();
      const pending = queue([patch(1)]);
      api.items.patch.mockRejectedValue(err);
      await flushOutbox();
      expect(db.recordFailure).not.toHaveBeenCalled();
      expect(pending).toHaveLength(1);
    }
  });
});
