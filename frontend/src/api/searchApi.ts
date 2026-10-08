import { axiosClient } from "./axiosClient";

export type SearchHit = { id: string; title: string; subtitle: string; status: string; link: string };
export type SearchGroup = "animals" | "tasks" | "documents" | "people" | "farms";
export type SearchResults = Record<SearchGroup, SearchHit[]>;

export async function searchEverything(query: string, signal?: AbortSignal): Promise<SearchResults> {
  const { data } = await axiosClient.get<SearchResults>("/search", { params: { q: query }, signal });
  return data;
}
