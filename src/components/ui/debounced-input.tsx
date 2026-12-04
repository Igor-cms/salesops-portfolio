import { useState, useEffect, useCallback } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface DebouncedInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value: string | number | null | undefined;
  onDebouncedChange: (value: string) => void;
  debounceMs?: number;
}

export function DebouncedInput({
  value,
  onDebouncedChange,
  debounceMs = 500,
  className,
  ...props
}: DebouncedInputProps) {
  const [localValue, setLocalValue] = useState<string>(value?.toString() ?? '');

  // Sync local value when external value changes (e.g., from fetch)
  useEffect(() => {
    setLocalValue(value?.toString() ?? '');
  }, [value]);

  // Debounced update to parent/database
  useEffect(() => {
    const currentValue = value?.toString() ?? '';
    if (localValue === currentValue) return;

    const timer = setTimeout(() => {
      onDebouncedChange(localValue);
    }, debounceMs);

    return () => clearTimeout(timer);
  }, [localValue, debounceMs, onDebouncedChange, value]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalValue(e.target.value);
  }, []);

  return (
    <Input
      {...props}
      value={localValue}
      onChange={handleChange}
      className={cn(className)}
    />
  );
}
