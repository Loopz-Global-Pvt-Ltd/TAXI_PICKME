"use client";

import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";

// Define the valid currency codes
type Currency = "USD" | "EUR" | "LKR";

// Map currency codes to display names
const currencyDisplayNames: Record<Currency, string> = {
  USD: "USD ($)",
  EUR: "EUR (€)",
  LKR: "LKR (Rs)",
};

interface CurrencyContextType {
  currency: Currency;
  setCurrency: (currency: Currency) => void;
  formatPrice: (priceInUSD: number) => string;
  rates: Record<string, number>;
  isLoading: boolean;
  getCurrencyDisplayName: (currency: Currency) => string;
}

const CurrencyContext = createContext<CurrencyContextType | undefined>(undefined);

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<Currency>("USD");
  const [rates, setRates] = useState<Record<string, number>>({
    USD: 1,
    EUR: 0.9,
    LKR: 300,
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Load persisted currency
    const stored = localStorage.getItem("selected_currency") as Currency | null;
    if (stored && ["USD", "EUR", "LKR"].includes(stored)) {
      setCurrencyState(stored);
    } else {
      // Set default currency without logging an error for null
      if (stored !== null) {
        console.error(`Invalid currency code in localStorage: ${stored}`);
      }
      setCurrencyState("USD"); // Default to USD if invalid or null
    }
  
    // Fetch live rates
    const fetchRates = async () => {
      try {
        const res = await fetch("/api/currency/rates");
        const data = await res.json();
        if (data.success && data.data) {
          setRates(data.data);
        }
      } catch (error) {
        console.error("Failed to fetch currency rates", error);
      } finally {
        setIsLoading(false);
      }
    };
  
    fetchRates();
  }, []);

  const setCurrency = (newCurrency: Currency) => {
    // Ensure only valid ISO currency codes are set
    if (["USD", "EUR", "LKR"].includes(newCurrency)) {
      setCurrencyState(newCurrency);
      localStorage.setItem("selected_currency", newCurrency);
    } else {
      console.error(`Invalid currency code: ${newCurrency}`);
    }
  };

  const formatPrice = (priceInUSD: number) => {
    const rate = rates[currency] || 1;
    const converted = priceInUSD * rate;
  
    return new Intl.NumberFormat(currency === "LKR" ? "en-LK" : "en-US", {
      style: "decimal",
      minimumFractionDigits: currency === "LKR" ? 0 : 2,
      maximumFractionDigits: currency === "LKR" ? 0 : 2,
    }).format(converted);
  };

  const getCurrencyDisplayName = (currency: Currency) => {
    return currencyDisplayNames[currency];
  };

  return (
    <CurrencyContext.Provider
      value={{
        currency,
        setCurrency,
        formatPrice,
        rates,
        isLoading,
        getCurrencyDisplayName,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  const context = useContext(CurrencyContext);
  if (context === undefined) {
    throw new Error("useCurrency must be used within a CurrencyProvider");
  }
  return context;
}