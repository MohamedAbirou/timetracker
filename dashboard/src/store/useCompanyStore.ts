import { create } from "zustand";
import { persist } from "zustand/middleware";

interface CompanyState {
  /** null = "All Companies" (no filter) */
  selectedCompanyId: number | null;
  setCompanyId: (id: number | null) => void;
}

export const useCompanyStore = create<CompanyState>()(
  persist(
    (set) => ({
      selectedCompanyId: null,
      setCompanyId: (id) => set({ selectedCompanyId: id }),
    }),
    {
      name: "tracker-company",
    },
  ),
);
