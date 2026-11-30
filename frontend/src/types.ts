export type Language = "en" | "hi" | "mr" | "gu";
export type SpeechLanguage = `${string}-IN`;
export type QuantityUnit = "quintal" | "kg";
export type ConversationStep = "welcome" | "clarify" | "review" | "confirm" | "loading" | "result" | "error";
export type DataMode = "demo" | "live";

export interface Labels {
  en: string;
  hi: string;
  mr: string;
  gu?: string;
}

export interface Crop {
  id: string;
  labels: Labels;
  aliases: string[];
  markets: Record<string, MarketPrice>;
}

export interface Mandi {
  id: string;
  labels: Labels;
  aliases: string[];
}

export interface MarketPrice {
  price_per_quintal_inr: number;
  transport_cost_per_lot_inr: number;
}

export interface DemoData {
  dataset_status: "demo";
  is_live: false;
  dataset_version: string;
  prepared_at: string;
  price_basis: string;
  disclaimer: string;
  excluded_costs: string[];
  crops: Crop[];
  mandis: Mandi[];
}

export interface LiveMarketSummary {
  market: string;
  district: string;
  state: string;
  crop_indices: number[];
}

export interface LiveCatalogResponse {
  synced_at?: string | null;
  latest_arrival_date?: string | null;
  states: string[];
  crops: string[];
  markets: LiveMarketSummary[];
}

export interface DraftRequest {
  crop_id: string;
  quantity: string;
  quantity_unit: QuantityUnit;
  quantity_unit_confirmed: boolean;
  mandi_a_id: string;
  mandi_b_id: string;
  state_a?: string;
  state_b?: string;
  transcript: string;
}

export interface MandiResult {
  mandi_id: string;
  mandi_name: string;
  price_per_quintal_inr: number;
  gross_proceeds_inr: number;
  transport_cost_per_lot_inr: number;
  estimated_net_proceeds_inr: number;
  variety?: string | null;
  arrival_date?: string | null;
}

export interface CompareResponse {
  data_status: "demo" | "official_daily";
  is_live: false;
  dataset_version: string;
  prepared_at: string;
  crop: { id: string; labels: Labels };
  quantity: { entered_value: string; entered_unit: QuantityUnit; quintals: string };
  results: MandiResult[];
  recommended_mandi_id: string | null;
  net_difference_inr: number;
  outcome: "recommendation" | "tie";
  disclaimer: string;
  excluded_costs: string[];
  source_name?: string;
  latest_arrival_date?: string;
  stale?: boolean;
  price_basis?: string;
}
