import type {
  CreateOpnameInput,
  UpdateOpnameInput,
} from "@/features/inventory/schemas";
import { NotFoundError } from "@/lib/errors";
import { opnameRepository } from "@/server/repositories/opname.repository";
import type { VerifiedAuthContext } from "@/types/auth";
import type { StockOpnameStatus } from "@/types/enums";

export const opnameService = {
  async listOpnames(
    auth: VerifiedAuthContext,
    params?: { status?: StockOpnameStatus; limit?: number },
  ) {
    return opnameRepository.listByStore({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      status: params?.status,
      limit: params?.limit,
    });
  },

  async getOpnameDetail(auth: VerifiedAuthContext, opnameId: string) {
    const opname = await opnameRepository.findById({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      opnameId,
    });
    if (!opname) {
      throw new NotFoundError("Sesi Stock Opname tidak ditemukan.");
    }
    return opname;
  },

  async createDraft(
    auth: VerifiedAuthContext,
    input: CreateOpnameInput,
    ipAddress?: string | null,
  ) {
    return opnameRepository.createDraft({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      storeCode: auth.store.code,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      notes: input.notes ?? null,
      items: input.items,
      ipAddress,
    });
  },

  async updateDraft(
    auth: VerifiedAuthContext,
    opnameId: string,
    input: UpdateOpnameInput,
    ipAddress?: string | null,
  ) {
    return opnameRepository.updateDraft({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      opnameId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      notes: input.notes ?? null,
      items: input.items,
      ipAddress,
    });
  },

  async cancelDraft(
    auth: VerifiedAuthContext,
    opnameId: string,
    ipAddress?: string | null,
  ) {
    return opnameRepository.cancelDraft({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      opnameId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      ipAddress,
    });
  },

  async finalizeOpname(
    auth: VerifiedAuthContext,
    opnameId: string,
    ipAddress?: string | null,
  ) {
    return opnameRepository.finalizeOpnameAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      stockPolicy: auth.tenant.stockPolicy,
      opnameId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      ipAddress,
    });
  },
};
