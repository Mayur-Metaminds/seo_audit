"use client";

import { useEffect } from "react";
import { useAppChrome } from "@/components/layout/AppChrome";

/** Locks header navigation for pages that must not expose the audit tool. */
export function IsolateChrome({ children }: { children?: React.ReactNode }) {
  const { setIsolate } = useAppChrome();
  useEffect(() => {
    setIsolate(true);
    return () => setIsolate(false);
  }, [setIsolate]);
  return children ? <>{children}</> : null;
}
