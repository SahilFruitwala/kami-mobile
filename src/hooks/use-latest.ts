import { useEffect, useRef } from 'react';

/**
 * A ref that always holds the latest `value` (updated after each render). For handlers that must
 * keep a stable identity — e.g. props of a DOM component, where a new function means a bridge
 * round-trip — yet read current state when they run.
 */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}
