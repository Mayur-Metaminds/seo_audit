"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

type AppChromeValue = {
  isolate: boolean;
  setIsolate: (value: boolean) => void;
};

const AppChromeContext = createContext<AppChromeValue>({
  isolate: false,
  setIsolate: () => undefined,
});

export function AppChromeProvider({ children }: { children: ReactNode }) {
  const [isolate, setIsolate] = useState(false);
  const value = useMemo(() => ({ isolate, setIsolate }), [isolate]);
  return <AppChromeContext.Provider value={value}>{children}</AppChromeContext.Provider>;
}

export function useAppChrome() {
  return useContext(AppChromeContext);
}
