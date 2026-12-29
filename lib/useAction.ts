"use client";

import { ConvexError } from "convex/values";
import { useState } from "react";

/** Runs one server call at a time and turns its failure into a readable message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run(work: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError(undefined);
    try {
      await work();
      return true;
    } catch (e) {
      setError(e instanceof ConvexError ? String(e.data) : "Something went wrong. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, run };
}
