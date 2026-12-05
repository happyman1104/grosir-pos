import { z } from "zod";

/** Batas maksimum kolom MySQL DECIMAL(15, 2) dan DECIMAL(15, 3). */
export const MAX_MONEY_VALUE = 9999999999999.99;
export const MAX_QTY_VALUE = 999999999999.999;

const DECIMAL_PATTERN = /^\d+(\.\d+)?$/;

export interface DecimalStringOptions {
  /** Izinkan nilai 0 (default: false, artinya harus lebih dari 0). */
  allowZero?: boolean;
  /** Nilai maksimum yang diizinkan (default: MAX_MONEY_VALUE). */
  max?: number;
  /** Jumlah digit desimal maksimum (default: 2). */
  maxDecimals?: number;
  /** Pesan error kustom. */
  message?: string;
}

/**
 * Memvalidasi string angka desimal non-negatif secara ketat:
 * menolak string kosong, notasi ilmiah (1e20), "Infinity", tanda minus,
 * serta nilai yang melebihi presisi kolom DECIMAL di MySQL.
 */
export function isValidDecimalString(
  raw: string,
  options: DecimalStringOptions = {},
): boolean {
  const val = raw.trim();
  if (!DECIMAL_PATTERN.test(val)) return false;

  const maxDecimals = options.maxDecimals ?? 2;
  const fraction = val.split(".")[1];
  if (fraction && fraction.length > maxDecimals) return false;

  const num = Number(val);
  if (!Number.isFinite(num)) return false;
  if (options.allowZero ? num < 0 : num <= 0) return false;
  if (num > (options.max ?? MAX_MONEY_VALUE)) return false;
  return true;
}

export function decimalString(options: DecimalStringOptions = {}) {
  const maxDecimals = options.maxDecimals ?? 2;
  const defaultMessage = options.allowZero
    ? `Nilai harus berupa angka 0 atau lebih (maksimal ${maxDecimals} angka desimal).`
    : `Nilai harus berupa angka lebih dari 0 (maksimal ${maxDecimals} angka desimal).`;

  return z
    .string()
    .trim()
    .refine((val) => isValidDecimalString(val, options), {
      message: options.message ?? defaultMessage,
    });
}

/** Nominal uang (DECIMAL 15,2), harus lebih dari 0. */
export const positiveMoneyString = () => decimalString({ maxDecimals: 2 });
/** Nominal uang (DECIMAL 15,2), boleh 0. */
export const nonNegativeMoneyString = () =>
  decimalString({ allowZero: true, maxDecimals: 2 });
/** Kuantitas (DECIMAL 15,3), harus lebih dari 0. */
export const positiveQtyString = () =>
  decimalString({ maxDecimals: 3, max: MAX_QTY_VALUE });
/** Kuantitas (DECIMAL 15,3), boleh 0. */
export const nonNegativeQtyString = () =>
  decimalString({ allowZero: true, maxDecimals: 3, max: MAX_QTY_VALUE });
