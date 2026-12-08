import { API_URL } from '@/lib/api/client';
import { authEnabled } from '@/lib/auth/provider';

/** Server-backed screens (shelves, lookups…) only work once an account and API address are configured. */
export const serverReady = authEnabled && API_URL.length > 0;
