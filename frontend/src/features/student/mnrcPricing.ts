import type { LatinHonorsClaim, ReviewPhase } from "@/features/student/types";

export interface PaymentChannelAccount {
  id: "bdo" | "gcash" | "security_bank";
  bankLabel: string;
  accountName: string;
  accountNumber: string;
}

export const MNRC_PAYMENT_CHANNELS: PaymentChannelAccount[] = [
  {
    id: "bdo",
    bankLabel: "BDO",
    accountName: "NESTOR S. ARCE JR",
    accountNumber: "006760007491",
  },
  {
    id: "gcash",
    bankLabel: "GCash",
    accountName: "NESTOR S. ARCE JR",
    accountNumber: "09177018590",
  },
  {
    id: "security_bank",
    bankLabel: "Security Bank",
    accountName: "NESTOR ARCE JR",
    accountNumber: "0000019983809",
  },
];

export const MNRC_PRICING_CENTAVOS = {
  registrationFee: 500_000, // ₱5,000 (Deductible and Non-Refundable)
  fullTuition: 2_550_000, // ₱25,500 (Full Package; Final Coaching Included)
  finalCoachingOnly: 600_000, // ₱6,000 (One-Time Payment)
  bridgingOnly: 500_000, // ₱5,000 (Online pre-registration bridging rate)
  bridgingPackage: 1_500_000, // ₱15,000 (Bridging + Reinforcement + Final Coaching)
} as const;

export const NLE_BRIDGING_META = {
  title: "NLE Bridging Program",
  dateRange: "January 11, 2027 – March 21, 2027",
} as const;

export const MNRC_PROMO_DISCOUNTS = [
  {
    label: "Full payment upon enrollment",
    detail: "Save ₱2,000",
  },
  {
    label: "Group enrollment (10 students and above)",
    detail: "Save ₱1,000 each on downpayment when enrolling together",
  },
] as const;

export const MNRC_HONORS_DISCOUNT_RATES: Record<LatinHonorsClaim, number> = {
  none: 0,
  honorable_mention: 0.1,
  cum_laude: 0.2,
  magna_cum_laude: 0.3,
  summa_cum_laude: 0.5,
};

export const HONORS_LABELS: Record<LatinHonorsClaim, string> = {
  none: "None",
  honorable_mention: "Honorable Mention (10%)",
  cum_laude: "Cum Laude (20%)",
  magna_cum_laude: "Magna Cum Laude (30%)",
  summa_cum_laude: "Summa Cum Laude (50%)",
};

export const REVIEW_PHASE_LABELS: Record<ReviewPhase, string> = {
  full_review: "Full Review Program",
  final_coaching: "Final Coaching Only",
  bridging_only: "NLE Bridging Program Only",
  bridging_package: "NLE Bridging + Reinforcement + Final Coaching",
};
