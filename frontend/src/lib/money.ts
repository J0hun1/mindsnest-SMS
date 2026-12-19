const phpFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format integer centavos (e.g., 1500000 -> "₱15,000.00").
 * Never accept floating-point amounts from the API.
 */
export function formatCentavosToPHP(centavos: number): string {
  if (!Number.isSafeInteger(centavos)) {
    throw new RangeError(`Expected safe integer centavos, received: ${centavos}`);
  }
  return phpFormatter.format(centavos / 100);
}
