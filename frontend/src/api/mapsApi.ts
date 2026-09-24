import { axiosClient } from "./axiosClient";

export type MapSearchResult = {
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
};

export async function searchMaps(query: string): Promise<MapSearchResult[]> {
  const { data } = await axiosClient.get<{ results: MapSearchResult[] }>("/maps/search", { params: { query } });
  return data.results;
}
