import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

type Serializer<T> = {
  parse: (raw: string | null) => T;
  stringify: (value: T) => string | null;
};

const stringSerializer: Serializer<string> = {
  parse: (raw) => raw ?? '',
  stringify: (value) => (value ? value : null),
};

const booleanSerializer: Serializer<boolean> = {
  parse: (raw) => raw === '1' || raw === 'true',
  stringify: (value) => (value ? '1' : null),
};

export function useUrlState<T = string>(
  key: string,
  defaultValue: T,
  serializer?: Serializer<T>,
): [T, (value: T | ((prev: T) => T)) => void] {
  const [searchParams, setSearchParams] = useSearchParams();

  const ser = (serializer ?? (stringSerializer as unknown as Serializer<T>));

  const value = useMemo<T>(() => {
    const raw = searchParams.get(key);
    if (raw === null) return defaultValue;
    return ser.parse(raw);
  }, [searchParams, key, defaultValue, ser]);

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(value) : next;
      const serialized = ser.stringify(resolved);
      const params = new URLSearchParams(searchParams);
      const currentSerialized = ser.stringify(defaultValue);
      if (serialized === null || serialized === currentSerialized) {
        params.delete(key);
      } else {
        params.set(key, serialized);
      }
      setSearchParams(params, { replace: true });
    },
    [value, ser, searchParams, setSearchParams, key, defaultValue],
  );

  return [value, setValue];
}

export function useUrlTab(defaultTab: string, paramKey = 'tab'): [string, (value: string) => void] {
  return useUrlState<string>(paramKey, defaultTab);
}

export function useUrlBoolean(key: string, defaultValue = false): [boolean, (value: boolean | ((prev: boolean) => boolean)) => void] {
  return useUrlState<boolean>(key, defaultValue, booleanSerializer);
}
