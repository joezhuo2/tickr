import { invoke } from "@tauri-apps/api/core";

export const fetchPublic = (url: string) => invoke<string>("fetch_public", { url });

export async function fetchJson<T = unknown>(url: string): Promise<T> {
  return JSON.parse(await fetchPublic(url)) as T;
}
