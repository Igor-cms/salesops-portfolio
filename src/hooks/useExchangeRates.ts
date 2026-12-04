import { useState, useEffect, useCallback } from 'react';

interface ExchangeRates {
  BRL: number;
  EUR: number;
  USD: number;
}

const DEFAULT_RATES: ExchangeRates = {
  BRL: 1,
  EUR: 6.20,  // Fallback
  USD: 5.20,  // Fallback
};

export function useExchangeRates() {
  const [rates, setRates] = useState<ExchangeRates>(DEFAULT_RATES);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    const fetchExchangeRates = async () => {
      setIsLoading(true);
      setError(null);
      
      try {
        const [eurRes, usdRes] = await Promise.all([
          fetch('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=BRL'),
          fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=BRL'),
        ]);
        
        const eurData = await eurRes.json();
        const usdData = await usdRes.json();
        
        setRates({
          BRL: 1,
          EUR: eurData.rates?.BRL || DEFAULT_RATES.EUR,
          USD: usdData.rates?.BRL || DEFAULT_RATES.USD,
        });
      } catch (err) {
        console.error('Failed to fetch exchange rates, using fallback:', err);
        setError(err instanceof Error ? err : new Error('Failed to fetch exchange rates'));
        // Keep using default rates on error
      } finally {
        setIsLoading(false);
      }
    };
    
    fetchExchangeRates();
  }, []);

  const convertToBRL = useCallback((amount: number, currency: string): number => {
    const rate = rates[currency as keyof ExchangeRates] || 1;
    return amount * rate;
  }, [rates]);

  const formatBRL = useCallback((value: number): string => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  }, []);

  return {
    rates,
    isLoading,
    error,
    convertToBRL,
    formatBRL,
  };
}
