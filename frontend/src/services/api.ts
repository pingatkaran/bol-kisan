import type { CompareResponse, DataMode, DemoData, DraftRequest, LiveCatalogResponse } from "../types";

export interface HealthResponse {
  status: "ok";
  demo_data_available?: boolean;
  optional_tts_configured: boolean;
  official_mandi_data_configured?: boolean;
}

export interface IndianVoice {
  id: string;
  name: string;
  language: string;
  language_name: string;
  gender: string;
  tagline: string;
}

export interface VoiceCatalogResponse {
  voices: IndianVoice[];
  count: number;
  default_voice_ids: Record<string, string>;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function parseError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string | Array<{ msg: string }> };
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail)) return body.detail.map((item) => item.msg).join(". ");
  } catch {
    // The localized UI will show a safe fallback message.
  }
  return `Request failed with status ${response.status}`;
}

export async function getDemoData(signal?: AbortSignal): Promise<DemoData> {
  const response = await fetch("/api/demo-data", { signal });
  if (!response.ok) throw new ApiError(await parseError(response), response.status);
  return response.json() as Promise<DemoData>;
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch("/health", { signal });
  if (!response.ok) throw new ApiError(await parseError(response), response.status);
  return response.json() as Promise<HealthResponse>;
}

export async function getIndianVoices(signal?: AbortSignal): Promise<VoiceCatalogResponse> {
  const response = await fetch("/api/voices", { signal });
  if (!response.ok) throw new ApiError(await parseError(response), response.status);
  return response.json() as Promise<VoiceCatalogResponse>;
}

export async function getLiveCatalog(signal?: AbortSignal): Promise<LiveCatalogResponse | null> {
  const response = await fetch("/api/live-catalog", { signal });
  if (!response.ok) throw new ApiError(await parseError(response), response.status);
  const body = (await response.json()) as Partial<LiveCatalogResponse>;
  if (!Array.isArray(body?.markets) || !Array.isArray(body?.crops) || !Array.isArray(body?.states)) {
    return null;
  }
  return body as LiveCatalogResponse;
}

export async function compareMandis(draft: DraftRequest, mode: DataMode, signal?: AbortSignal): Promise<CompareResponse> {
  const response = await fetch("/api/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      crop_id: draft.crop_id,
      quantity: Number(draft.quantity),
      quantity_unit: draft.quantity_unit,
      mandi_a_id: draft.mandi_a_id,
      mandi_b_id: draft.mandi_b_id,
      state_a: draft.state_a || undefined,
      state_b: draft.state_b || undefined,
      confirmed_by_user: true,
      data_mode: mode,
    }),
    signal,
  });
  if (!response.ok) throw new ApiError(await parseError(response), response.status);
  return response.json() as Promise<CompareResponse>;
}
