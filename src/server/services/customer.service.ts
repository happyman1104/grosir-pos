import type {
  CreateCustomerInput,
  UpdateCustomerInput,
} from "@/features/customers/schemas";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { customerRepository } from "@/server/repositories/customer.repository";
import type { VerifiedAuthContext } from "@/types/auth";

function normalizePhone(phone?: string | null): string | null {
  const cleaned = phone?.trim();
  if (!cleaned) return null;
  return cleaned.replace(/\s+/g, "");
}

export const customerService = {
  async listCustomers(
    auth: VerifiedAuthContext,
    params?: { search?: string; includeInactive?: boolean },
  ) {
    return customerRepository.listByTenant({
      tenantId: auth.tenant.id,
      search: params?.search,
      includeInactive: params?.includeInactive,
    });
  },

  async getCustomerDetail(auth: VerifiedAuthContext, customerId: string) {
    const detail = await customerRepository.findByIdWithHistory(
      auth.tenant.id,
      customerId,
      {
        storeId: auth.store.id,
        canSwitchStore: auth.canSwitchStore,
      },
    );
    if (!detail) {
      throw new NotFoundError("Data pelanggan tidak ditemukan.");
    }
    return detail;
  },

  async createCustomer(
    auth: VerifiedAuthContext,
    input: CreateCustomerInput,
    ipAddress?: string | null,
  ) {
    const normalizedCode = input.code?.trim().toUpperCase() || null;

    if (normalizedCode) {
      const existingCode = await customerRepository.findByCode(
        auth.tenant.id,
        normalizedCode,
      );
      if (existingCode) {
        throw new ConflictError(
          `Kode pelanggan "${normalizedCode}" sudah digunakan pelanggan lain.`,
        );
      }
    }

    return customerRepository.createCustomer({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      code: normalizedCode,
      name: input.name.trim(),
      phoneWhatsapp: normalizePhone(input.phoneWhatsapp),
      address: input.address?.trim() || null,
      ipAddress,
    });
  },

  async updateCustomer(
    auth: VerifiedAuthContext,
    customerId: string,
    input: UpdateCustomerInput,
    ipAddress?: string | null,
  ) {
    const existing = await customerRepository.findByIdWithHistory(
      auth.tenant.id,
      customerId,
      {
        storeId: auth.store.id,
        canSwitchStore: auth.canSwitchStore,
      },
    );
    if (!existing) {
      throw new NotFoundError("Data pelanggan tidak ditemukan.");
    }

    const normalizedCode = input.code.trim().toUpperCase();
    if (normalizedCode !== existing.code) {
      const taken = await customerRepository.findByCode(
        auth.tenant.id,
        normalizedCode,
      );
      if (taken && taken.id !== customerId) {
        throw new ConflictError(
          `Kode pelanggan "${normalizedCode}" sudah digunakan pelanggan lain.`,
        );
      }
    }

    return customerRepository.updateCustomer({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      customerId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      code: normalizedCode,
      name: input.name.trim(),
      phoneWhatsapp: normalizePhone(input.phoneWhatsapp),
      address: input.address?.trim() || null,
      isActive: input.isActive ?? existing.isActive,
      ipAddress,
    });
  },
};
