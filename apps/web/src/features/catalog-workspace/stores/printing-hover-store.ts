import { createContext, useContext } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand";
import { createStore } from "zustand/vanilla";

interface PrintingHoverState {
  ghostKey: string | null;
  printingId: string | null;
  setGhostKey: (key: string | null) => void;
  setPrintingId: (printingId: string | null) => void;
}

export type PrintingHoverStore = StoreApi<PrintingHoverState>;

export function createPrintingHoverStore(): PrintingHoverStore {
  return createStore<PrintingHoverState>()((set) => ({
    ghostKey: null,
    printingId: null,
    setGhostKey: (ghostKey) => set({ ghostKey }),
    setPrintingId: (printingId) => set({ printingId }),
  }));
}

export const PrintingHoverStoreContext = createContext<PrintingHoverStore | null>(null);

/** Null outside a provider: the admin card page shows the matrix without hover linking. */
export function usePrintingHoverStore(): PrintingHoverStore | null {
  return useContext(PrintingHoverStoreContext);
}

const idle = createPrintingHoverStore();

export function usePrintingHoverState<T>(selector: (state: PrintingHoverState) => T): T {
  return useStore(usePrintingHoverStore() ?? idle, selector);
}
