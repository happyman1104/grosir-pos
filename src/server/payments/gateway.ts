import { randomInt, randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { AppError } from "@/lib/errors";
import type {
  DigitalPaymentChannel,
  PaymentMethod,
  PaymentProvider,
} from "@/types/enums";

export const PAYMENT_EXPIRY_MINUTES = 30;

export const DIGITAL_PAYMENT_CHANNEL_META: Record<
  DigitalPaymentChannel,
  { label: string; bankCode: string | null; shortName: string }
> = {
  QRIS: { label: "QRIS Dinamis (Semua E-Wallet & Bank)", bankCode: null, shortName: "QRIS" },
  VA_BCA: { label: "Virtual Account BCA", bankCode: "BCA", shortName: "BCA VA" },
  VA_BRI: { label: "Virtual Account BRI", bankCode: "BRI", shortName: "BRI VA" },
  VA_BNI: { label: "Virtual Account BNI", bankCode: "BNI", shortName: "BNI VA" },
  VA_MANDIRI: {
    label: "Virtual Account Mandiri",
    bankCode: "MANDIRI",
    shortName: "Mandiri VA",
  },
};

const BANK_VA_PREFIX: Record<Exclude<DigitalPaymentChannel, "QRIS">, string> = {
  VA_BCA: "8808",
  VA_BRI: "26215",
  VA_BNI: "8277",
  VA_MANDIRI: "89022",
};

export function resolvePaymentProvider(): PaymentProvider {
  const configured = process.env.PAYMENT_PROVIDER?.trim().toUpperCase();
  const hasMidtransKey = Boolean(process.env.MIDTRANS_SERVER_KEY?.trim());
  if (configured === "MIDTRANS" && hasMidtransKey) {
    return "MIDTRANS";
  }
  return "MOCK";
}

export function isDevPaymentSimulationAllowed(provider?: PaymentProvider): boolean {
  const activeProvider = provider ?? resolvePaymentProvider();
  return activeProvider === "MOCK" && process.env.NODE_ENV !== "production";
}

export function resolveDigitalPaymentChannel(
  paymentMethod: PaymentMethod,
  requestedChannel?: DigitalPaymentChannel | null,
): DigitalPaymentChannel | null {
  if (paymentMethod === "CASH") {
    return null;
  }
  if (paymentMethod === "QRIS") {
    return "QRIS";
  }
  if (requestedChannel && requestedChannel !== "QRIS") {
    return requestedChannel;
  }
  return "VA_BCA";
}

export interface CreateChargeInput {
  externalOrderId: string;
  grossAmount: string;
  channel: DigitalPaymentChannel;
  customerName: string;
  customerPhone: string;
  storeName: string;
  now?: Date;
}

export interface CreatedChargeResult {
  provider: PaymentProvider;
  channel: DigitalPaymentChannel;
  externalOrderId: string;
  providerTransactionId: string;
  grossAmount: string;
  qrString: string | null;
  vaNumber: string | null;
  bankCode: string | null;
  paymentUrl: string | null;
  expiresAt: Date;
  rawResponse: string;
}

function generateMockVaNumber(
  channel: Exclude<DigitalPaymentChannel, "QRIS">,
): string {
  const prefix = BANK_VA_PREFIX[channel];
  const remainingDigits = Math.max(8, 16 - prefix.length);
  let suffix = "";
  for (let i = 0; i < remainingDigits; i++) {
    suffix += String(randomInt(0, 10));
  }
  return `${prefix}${suffix}`;
}

function buildMockQrisPayload(params: {
  externalOrderId: string;
  grossAmount: string;
  storeName: string;
}): string {
  const safeStore = params.storeName
    .replace(/[^A-Za-z0-9 ]/g, "")
    .trim()
    .slice(0, 25) || "GROSIRPOS";
  const amountInt = new Decimal(params.grossAmount).toFixed(0);
  return `00020101021226580014ID.GROSIRPOS.MOCK0118${params.externalOrderId}520454115303360540${amountInt.length}${amountInt}5802ID59${String(safeStore.length).padStart(2, "0")}${safeStore}6304MOCK`;
}

/**
 * Membuat tagihan pembayaran digital (QRIS Dinamis atau Virtual Account)
 * menggunakan adapter aktif (MOCK untuk dev lokal, MIDTRANS untuk Sandbox/Produksi).
 */
export async function createDigitalPaymentCharge(
  input: CreateChargeInput,
): Promise<CreatedChargeResult> {
  const provider = resolvePaymentProvider();
  const now = input.now ?? new Date();
  const expiresAt = new Date(
    now.getTime() + PAYMENT_EXPIRY_MINUTES * 60 * 1000,
  );
  const amountDec = new Decimal(input.grossAmount).toDecimalPlaces(2);
  if (amountDec.lte(0)) {
    throw new AppError("Nominal tagihan digital harus lebih besar dari 0.", 400);
  }

  const meta = DIGITAL_PAYMENT_CHANNEL_META[input.channel];

  if (provider === "MOCK") {
    const providerTransactionId = `MOCK-${randomUUID().slice(0, 12).toUpperCase()}`;
    const isQris = input.channel === "QRIS";
    const qrString = isQris
      ? buildMockQrisPayload({
          externalOrderId: input.externalOrderId,
          grossAmount: amountDec.toFixed(2),
          storeName: input.storeName,
        })
      : null;
    const vaNumber = !isQris
      ? generateMockVaNumber(input.channel as Exclude<DigitalPaymentChannel, "QRIS">)
      : null;

    const raw = {
      mode: "MOCK_SIMULATOR",
      transaction_id: providerTransactionId,
      order_id: input.externalOrderId,
      gross_amount: amountDec.toFixed(2),
      channel: input.channel,
      qr_string: qrString,
      va_number: vaNumber,
      expires_at: expiresAt.toISOString(),
    };

    return {
      provider: "MOCK",
      channel: input.channel,
      externalOrderId: input.externalOrderId,
      providerTransactionId,
      grossAmount: amountDec.toFixed(2),
      qrString,
      vaNumber,
      bankCode: meta.bankCode,
      paymentUrl: null,
      expiresAt,
      rawResponse: JSON.stringify(raw),
    };
  }

  // ==========================================================================
  // MIDTRANS CORE API ADAPTER (SANDBOX & PRODUCTION)
  // ==========================================================================
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim() ?? "";
  const isProd = process.env.MIDTRANS_IS_PRODUCTION === "true";
  const baseUrl = isProd
    ? "https://api.midtrans.com/v2/charge"
    : "https://api.sandbox.midtrans.com/v2/charge";

  const amountInt = Math.round(amountDec.toNumber());
  const basePayload: Record<string, unknown> = {
    transaction_details: {
      order_id: input.externalOrderId,
      gross_amount: amountInt,
    },
    customer_details: {
      first_name: input.customerName.slice(0, 100),
      phone: input.customerPhone.slice(0, 30),
    },
    custom_expiry: {
      expiry_duration: PAYMENT_EXPIRY_MINUTES,
      unit: "minute",
    },
  };

  if (input.channel === "QRIS") {
    basePayload.payment_type = "qris";
    basePayload.qris = { acquirer: "gopay" };
  } else if (input.channel === "VA_MANDIRI") {
    basePayload.payment_type = "echannel";
    basePayload.echannel = {
      bill_info1: "Pembayaran Pesanan",
      bill_info2: input.externalOrderId.slice(0, 30),
    };
  } else {
    const bankMap: Record<"VA_BCA" | "VA_BRI" | "VA_BNI", string> = {
      VA_BCA: "bca",
      VA_BRI: "bri",
      VA_BNI: "bni",
    };
    basePayload.payment_type = "bank_transfer";
    basePayload.bank_transfer = {
      bank: bankMap[input.channel as "VA_BCA" | "VA_BRI" | "VA_BNI"],
    };
  }

  const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
  const response = await fetch(baseUrl, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: authHeader,
    },
    body: JSON.stringify(basePayload),
  });

  const data = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;

  if (!response.ok || !data || String(data.status_code ?? "").startsWith("4") || String(data.status_code ?? "").startsWith("5")) {
    throw new AppError(
      String(
        data?.status_message ??
          "Gagal membuat tagihan pembayaran ke penyedia pembayaran.",
      ),
      502,
    );
  }

  let qrString: string | null =
    typeof data.qr_string === "string" ? data.qr_string : null;
  let paymentUrl: string | null = null;
  if (Array.isArray(data.actions)) {
    for (const act of data.actions as Array<{ name?: string; url?: string }>) {
      if (act.name === "generate-qr-code" && act.url) {
        paymentUrl = act.url;
      }
    }
  }

  let vaNumber: string | null = null;
  if (Array.isArray(data.va_numbers) && data.va_numbers.length > 0) {
    const first = data.va_numbers[0] as { va_number?: string };
    vaNumber = first.va_number ?? null;
  } else if (typeof data.bill_key === "string") {
    const biller = typeof data.biller_code === "string" ? `${data.biller_code}-` : "";
    vaNumber = `${biller}${data.bill_key}`;
  } else if (typeof data.permata_va_number === "string") {
    vaNumber = data.permata_va_number;
  }

  const parsedExpiry =
    typeof data.expiry_time === "string" ? new Date(data.expiry_time) : expiresAt;
  const finalExpiry = Number.isNaN(parsedExpiry.getTime())
    ? expiresAt
    : parsedExpiry;

  if (input.channel === "QRIS" && !qrString && paymentUrl) {
    qrString = paymentUrl;
  }

  return {
    provider: "MIDTRANS",
    channel: input.channel,
    externalOrderId: input.externalOrderId,
    providerTransactionId: String(data.transaction_id ?? input.externalOrderId),
    grossAmount: amountDec.toFixed(2),
    qrString,
    vaNumber,
    bankCode: meta.bankCode,
    paymentUrl,
    expiresAt: finalExpiry,
    rawResponse: JSON.stringify(data),
  };
}
