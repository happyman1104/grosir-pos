import type {
  CancelOnlineOrderInput,
  CompleteOnlineOrderInput,
  PublicCheckoutInput,
  UpdateOrderStatusInput,
} from "@/features/o2o/schemas";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { o2oRepository } from "@/server/repositories/o2o.repository";
import type { VerifiedAuthContext } from "@/types/auth";
import type { OnlineOrderStatus } from "@/types/enums";

export const o2oService = {
  async getPublicStorefront(tenantSlug: string, storeId?: string) {
    return o2oRepository.getPublicStorefront({ tenantSlug, storeId });
  },

  async createPublicOrder(
    tenantSlug: string,
    input: PublicCheckoutInput,
    ipAddress?: string | null,
  ) {
    return o2oRepository.createPublicOrder({
      tenantSlug,
      storeId: input.storeId,
      fulfillmentType: input.fulfillmentType,
      paymentMethod: input.paymentMethod,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      deliveryAddress: input.deliveryAddress?.trim() || null,
      deliveryNotes: input.deliveryNotes?.trim() || null,
      items: input.items,
      ipAddress,
    });
  },

  async trackPublicOrder(orderNumber: string, token?: string | null) {
    const order = await o2oRepository.findPublicOrderByNumber(
      orderNumber,
      token,
    );
    if (!order) {
      throw new NotFoundError(
        `Pesanan dengan kode "${orderNumber}" tidak ditemukan.`,
      );
    }
    return order;
  },

  async listStoreOrders(
    auth: VerifiedAuthContext,
    params?: {
      status?: OnlineOrderStatus | "ALL";
      search?: string;
      limit?: number;
    },
  ) {
    return o2oRepository.listOrders({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      status: params?.status,
      search: params?.search,
      limit: params?.limit,
    });
  },

  async countNewStoreOrders(auth: VerifiedAuthContext) {
    return o2oRepository.countNewOrders(auth.tenant.id, auth.store.id);
  },

  async updateOrderStatus(
    auth: VerifiedAuthContext,
    orderId: string,
    input: UpdateOrderStatusInput,
    ipAddress?: string | null,
  ) {
    return o2oRepository.transitionOrderStatusAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      orderId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      nextStatus: input.nextStatus,
      paymentStatus: input.paymentStatus,
      paymentReference: input.paymentReference,
      ipAddress,
    });
  },

  async completeOrder(
    auth: VerifiedAuthContext,
    orderId: string,
    input: CompleteOnlineOrderInput,
    ipAddress?: string | null,
  ) {
    if (
      auth.role !== "OWNER" &&
      auth.role !== "ADMIN" &&
      auth.role !== "CASHIER"
    ) {
      throw new ForbiddenError(
        "Hanya OWNER, ADMIN, atau KASIR yang dapat menyelesaikan pesanan ke penjualan.",
      );
    }

    return o2oRepository.completeOrderAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      orderId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      paymentMethod: input.paymentMethod,
      paymentReference: input.paymentReference,
      notes: input.notes,
      ipAddress,
    });
  },

  async cancelOrder(
    auth: VerifiedAuthContext,
    orderId: string,
    input: CancelOnlineOrderInput,
    ipAddress?: string | null,
  ) {
    if (
      auth.role !== "OWNER" &&
      auth.role !== "ADMIN" &&
      auth.role !== "CASHIER"
    ) {
      throw new ForbiddenError(
        "Hanya OWNER, ADMIN, atau KASIR yang dapat membatalkan pesanan online.",
      );
    }

    return o2oRepository.cancelOrderAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      orderId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      reason: input.reason,
      ipAddress,
    });
  },
};
