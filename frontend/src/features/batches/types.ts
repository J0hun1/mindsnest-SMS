export type ProgramCode = "PNLE" | "RTLE";

export interface PublicBatch {
  id: string;
  code: string;
  program: ProgramCode;
  name: string;
  modality: "F2F";
  capacity: number;
  confirmed_count: number;
  remaining_slots: number;
  tuition_centavos: number;
  min_downpayment_centavos: number;
  cum_laude_discount_centavos: number;
  magna_cum_laude_discount_centavos: number;
  summa_cum_laude_discount_centavos: number;
  start_date: string;
  end_date: string;
  access_expires_at: string;
  schedule_summary: string | null;
  is_open_for_registration: boolean;
}
