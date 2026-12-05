import type {
  AddShiftCashMovementInput,
  CloseShiftInput,
  OpenShiftInput,
} from "@/features/shifts/schemas";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { shiftRepository } from "@/server/repositories/shift.repository";
import type { VerifiedAuthContext } from "@/types/auth";
import type { ShiftStatus } from "@/types/shift";

function ensureShiftOperator(auth: VerifiedAuthContext) {
  if (
    auth.role !== "OWNER" &&
    auth.role !== "ADMIN" &&
    auth.role !== "CASHIER"
  ) {
    throw new ForbiddenError(
      `Peran ${auth.role} tidak diizinkan mengelola shift kasir.`,
    );
  }
}

async function ensureCashierOwnsShiftDevice(
  auth: VerifiedAuthContext,
  shiftId: string,
) {
  if (auth.role !== "CASHIER") return;
  if (!auth.device) {
    throw new ForbiddenError(
      "Kasir harus menggunakan terminal perangkat yang terikat untuk mengelola shift.",
    );
  }
  const targetShift = await shiftRepository.findById(
    auth.tenant.id,
    auth.store.id,
    shiftId,
  );
  if (!targetShift) {
    throw new NotFoundError("Data shift kasir tidak ditemukan.");
  }
  if (targetShift.deviceId !== auth.device.id) {
    throw new ForbiddenError(
      "Kasir hanya dapat mengelola shift yang dibuka pada terminal perangkat ini.",
    );
  }
}

export const shiftService = {
  async listShifts(
    auth: VerifiedAuthContext,
    params?: { status?: ShiftStatus; limit?: number },
  ) {
    const [activeShift, shifts] = await Promise.all([
      shiftRepository.getActiveShift({
        tenantId: auth.tenant.id,
        storeId: auth.store.id,
        deviceId: auth.device?.id ?? null,
      }),
      shiftRepository.listByStore({
        tenantId: auth.tenant.id,
        storeId: auth.store.id,
        status: params?.status,
        limit: params?.limit,
      }),
    ]);

    return { activeShift, shifts };
  },

  async getShiftDetail(auth: VerifiedAuthContext, shiftId: string) {
    const shift = await shiftRepository.findById(
      auth.tenant.id,
      auth.store.id,
      shiftId,
    );
    if (!shift) {
      throw new NotFoundError("Data shift kasir tidak ditemukan.");
    }
    return shift;
  },

  async openShift(
    auth: VerifiedAuthContext,
    input: OpenShiftInput,
    ipAddress?: string | null,
  ) {
    ensureShiftOperator(auth);

    return shiftRepository.openShiftAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      storeCode: auth.store.code,
      deviceId: auth.device?.id ?? null,
      deviceCode: auth.device?.deviceCode ?? null,
      actorUserId: auth.user.id,
      openingCash: input.openingCash,
      openingNotes: input.openingNotes ?? null,
      ipAddress,
    });
  },

  async addCashMovement(
    auth: VerifiedAuthContext,
    shiftId: string,
    input: AddShiftCashMovementInput,
    ipAddress?: string | null,
  ) {
    ensureShiftOperator(auth);
    await ensureCashierOwnsShiftDevice(auth, shiftId);

    return shiftRepository.addCashMovementAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      shiftId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      movementType: input.movementType,
      amount: input.amount,
      reason: input.reason,
      ipAddress,
    });
  },

  async closeShift(
    auth: VerifiedAuthContext,
    shiftId: string,
    input: CloseShiftInput,
    ipAddress?: string | null,
  ) {
    ensureShiftOperator(auth);
    await ensureCashierOwnsShiftDevice(auth, shiftId);

    return shiftRepository.closeShiftAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      shiftId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      closingCashActual: input.closingCashActual,
      closingNotes: input.closingNotes ?? null,
      ipAddress,
    });
  },
};
