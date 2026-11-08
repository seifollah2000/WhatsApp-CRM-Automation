/** Normalizes loose user input into an E.164 candidate (does not guess country codes). */
export function normalizePhone(input: string): string {
  const trimmed = input.trim();
  const cleaned = trimmed.replace(/[\s().-]/g, '');
  if (cleaned.startsWith('00')) return `+${cleaned.slice(2)}`;
  if (cleaned.startsWith('+')) return cleaned;
  return `+${cleaned}`;
}

export function isValidE164(value: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(value);
}

export function maskPhone(value: string): string {
  if (value.length <= 6) return value;
  return `${value.slice(0, 3)}••••${value.slice(-3)}`;
}

/** Converts WhatsApp wa_id (digits) to E.164. */
export function waIdToPhone(waId: string): string {
  const digits = waId.replace(/\D/g, '');
  return `+${digits}`;
}
