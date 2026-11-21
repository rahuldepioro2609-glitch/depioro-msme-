import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { Meta } from "./types";

export function useMeta() {
  return useQuery({ queryKey: ["meta"], queryFn: () => api<Meta>("/meta"), staleTime: Infinity });
}

export function useStateName() {
  const { data } = useMeta();
  return (code?: string | null) => data?.states.find((s) => s.code === code)?.name ?? code ?? "";
}
