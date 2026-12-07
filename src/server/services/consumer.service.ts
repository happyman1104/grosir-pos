import bcrypt from "bcryptjs";
import type {
  ConsumerChangePasswordInput,
  ConsumerLoginInput,
  ConsumerRegisterInput,
  SaveConsumerAddressInput,
  UpdateConsumerProfileInput,
} from "@/features/consumer/schemas";
import { normalizeWhatsappNumber } from "@/features/o2o/calculations";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from "@/lib/errors";
import { setConsumerSessionCookie } from "@/server/auth/consumer-cookies";
import { consumerRepository } from "@/server/repositories/consumer.repository";
import type {
  ConsumerOrderFilter,
  VerifiedConsumerContext,
} from "@/types/consumer";

const BCRYPT_SALT_ROUNDS = 10;
const DUMMY_BCRYPT_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8h7Z3G6p2nJ5kL0sF7Q2eR8tY9uW1S";

export const consumerService = {
  async register(input: ConsumerRegisterInput) {
    const normalizedPhone = normalizeWhatsappNumber(input.phone);
    if (!normalizedPhone) {
      throw new AppError("Format nomor WhatsApp tidak valid.", 400);
    }

    const existing = await consumerRepository.findByPhone(normalizedPhone);
    if (existing) {
      throw new ConflictError(
        "Nomor WhatsApp ini sudah terdaftar. Silakan masuk menggunakan kata sandi Anda.",
      );
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);
    const created = await consumerRepository.createConsumerAccount({
      phone: normalizedPhone,
      fullName: input.fullName.trim(),
      email: input.email?.trim() || null,
      passwordHash,
      ...(input.initialAddress
        ? {
            initialAddress: {
              label: input.initialAddress.label.trim(),
              fullAddress: input.initialAddress.fullAddress.trim(),
              notes: input.initialAddress.notes?.trim() || null,
            },
          }
        : {}),
    });

    await setConsumerSessionCookie({
      consumerId: created.id,
      tokenVersion: 1,
    });
    return created;
  },

  async login(input: ConsumerLoginInput) {
    const normalizedPhone = normalizeWhatsappNumber(input.phone);
    if (!normalizedPhone) {
      await bcrypt.compare(input.password, DUMMY_BCRYPT_HASH);
      throw new UnauthorizedError("Nomor WhatsApp atau kata sandi salah.");
    }

    const account = await consumerRepository.findByPhone(normalizedPhone);
    const valid = await bcrypt.compare(
      input.password,
      account ? account.passwordHash : DUMMY_BCRYPT_HASH,
    );
    if (!account || !valid) {
      throw new UnauthorizedError("Nomor WhatsApp atau kata sandi salah.");
    }

    if (!account.isActive) {
      throw new ForbiddenError("Akun pelanggan ini sedang dinonaktifkan.");
    }

    await consumerRepository.touchLastLogin(account.id);
    await setConsumerSessionCookie({
      consumerId: account.id,
      tokenVersion: account.tokenVersion,
    });

    return consumerRepository.findProfileById(account.id);
  },

  async updateProfile(
    consumer: VerifiedConsumerContext,
    input: UpdateConsumerProfileInput,
  ) {
    const nextEmail =
      input.email === undefined ? undefined : input.email?.trim() || null;

    return consumerRepository.updateProfile({
      consumerId: consumer.id,
      fullName: input.fullName.trim(),
      email: nextEmail,
    });
  },

  async changePassword(
    consumer: VerifiedConsumerContext,
    input: ConsumerChangePasswordInput,
  ) {
    const authAccount = await consumerRepository.findAuthById(consumer.id);
    if (!authAccount || !authAccount.isActive) {
      throw new UnauthorizedError("Akun pelanggan tidak ditemukan.");
    }

    const valid = await bcrypt.compare(
      input.currentPassword,
      authAccount.passwordHash,
    );
    if (!valid) {
      throw new AppError("Kata sandi saat ini tidak sesuai.", 400);
    }

    const nextHash = await bcrypt.hash(input.newPassword, BCRYPT_SALT_ROUNDS);
    const { tokenVersion } = await consumerRepository.updatePasswordHash(
      consumer.id,
      nextHash,
    );
    // Perbarui cookie di perangkat saat ini agar tetap login sementara semua sesi perangkat lain langsung dicabut
    await setConsumerSessionCookie({
      consumerId: consumer.id,
      tokenVersion,
    });
  },

  async listAddresses(consumer: VerifiedConsumerContext) {
    return consumerRepository.listAddresses(consumer.id);
  },

  async createAddress(
    consumer: VerifiedConsumerContext,
    input: SaveConsumerAddressInput,
  ) {
    const normalizedRecipientPhone =
      normalizeWhatsappNumber(input.recipientPhone) ??
      input.recipientPhone.trim();

    return consumerRepository.createAddress({
      consumerId: consumer.id,
      label: input.label.trim(),
      recipientName: input.recipientName.trim(),
      recipientPhone: normalizedRecipientPhone,
      fullAddress: input.fullAddress.trim(),
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      notes: input.notes?.trim() || null,
      isDefault: input.isDefault,
    });
  },

  async updateAddress(
    consumer: VerifiedConsumerContext,
    addressId: string,
    input: SaveConsumerAddressInput,
  ) {
    const normalizedRecipientPhone =
      normalizeWhatsappNumber(input.recipientPhone) ??
      input.recipientPhone.trim();

    return consumerRepository.updateAddress({
      consumerId: consumer.id,
      addressId,
      label: input.label.trim(),
      recipientName: input.recipientName.trim(),
      recipientPhone: normalizedRecipientPhone,
      fullAddress: input.fullAddress.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      notes: input.notes?.trim() || null,
      isDefault: input.isDefault,
    });
  },

  async deleteAddress(consumer: VerifiedConsumerContext, addressId: string) {
    await consumerRepository.deleteAddress({
      consumerId: consumer.id,
      addressId,
    });
  },

  async listOrders(
    consumer: VerifiedConsumerContext,
    params?: {
      status?: ConsumerOrderFilter;
      q?: string;
      limit?: number;
      offset?: number;
    },
  ) {
    return consumerRepository.listOrdersForConsumer({
      consumerId: consumer.id,
      normalizedPhone: consumer.phone,
      status: params?.status,
      q: params?.q,
      limit: params?.limit,
      offset: params?.offset,
    });
  },
};
