import { axiosClient } from "./axiosClient";
import type { LoRaNode, NewLoRaNode } from "../types/infrastructure";

export async function getLoRaNodes(): Promise<LoRaNode[]> {
  const { data } = await axiosClient.get<LoRaNode[]>("/lora-nodes");
  return data;
}

export async function createLoRaNode(payload: NewLoRaNode): Promise<LoRaNode> {
  const { data } = await axiosClient.post<LoRaNode>("/lora-nodes", payload);
  return data;
}
