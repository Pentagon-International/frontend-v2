/** One charge line for the totals strip. `amount` is the local amount, already signed. */
export type ChargeTaxTotalsLine = {
  charge_id?: number | null;
  charge_code?: string | null;
  charge_name?: string | null;
  /** ChargeMaster.tax from the database (`is_tax` in the API response). */
  is_tax?: boolean | null;
  amount: number | null | undefined;
};

export type ChargeTaxTotalsBox = { key: string; label: string; value: number };

/** GST held in columns on the charge lines, already signed and summed. */
export type ChargeColumnTaxes = { cgst: number; sgst: number; igst: number };

/**
 * Taxable Amount, one box per tax charge present in the lines, Grand Total.
 * Only `is_tax` decides what is a tax; the box label is charge_code
 * (charge_name only when a line has no code yet).
 *
 * `columnTaxes`: customer invoices get their tax lines only on posting. Until
 * then the GST in the CGST/SGST/IGST columns is shown; it is ignored as soon as
 * the lines contain a tax charge, so GST is never counted twice.
 */
export function buildChargeTaxTotals(
  lines: ChargeTaxTotalsLine[],
  columnTaxes?: ChargeColumnTaxes | null,
): ChargeTaxTotalsBox[] {
  let taxable = 0;
  let taxTotal = 0;
  const taxes = new Map<string, ChargeTaxTotalsBox>();

  for (const line of lines) {
    const amount = Number(line.amount ?? 0) || 0;
    if (line.is_tax !== true) {
      taxable += amount;
      continue;
    }
    taxTotal += amount;
    const label =
      String(line.charge_code ?? "").trim() ||
      String(line.charge_name ?? "").trim() ||
      "Tax";
    const key =
      line.charge_id != null ? `tax-${line.charge_id}` : `tax-${label}`;
    const box = taxes.get(key);
    if (box) box.value += amount;
    else taxes.set(key, { key, label, value: amount });
  }

  if (taxes.size === 0 && columnTaxes) {
    for (const kind of ["cgst", "sgst", "igst"] as const) {
      const value = columnTaxes[kind];
      if (!value) continue;
      taxTotal += value;
      taxes.set(kind, { key: kind, label: kind.toUpperCase(), value });
    }
  }

  return [
    { key: "taxable", label: "Taxable Amount", value: taxable },
    ...Array.from(taxes.values()),
    { key: "grand-total", label: "Grand Total", value: taxable + taxTotal },
  ];
}
