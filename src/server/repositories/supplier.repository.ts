import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { SaveSupplierInput } from "@/features/procurement/schemas";
import { prisma } from "@/infrastructure/database/prisma";
import { AppError, NotFoundError } from "@/lib/errors";
import type { SupplierDTO } from "@/types/procurement";

function generateSupplierCode(): string {
  return `SUP-${randomBytes(2).toString("hex").toUpperCase()}`;
}

function serializeSupplier(row: {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  phoneWhatsapp: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  _count: { purchaseOrders: number };
}): SupplierDTO {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    contactName: row.contactName,
    phoneWhatsapp: row.phoneWhatsapp,
    email: row.email,
    address: row.address,
    notes: row.notes,
    isActive: row.isActive,
    purchaseOrderCount: row._count.purchaseOrders,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const supplierRepository = {
  async listByTenant(params: {
    tenantId: string;
    status?: "ACTIVE" | "ARCHIVED" | "ALL";
    search?: string;
  }): Promise<SupplierDTO[]> {
    const keyword = params.search?.trim();
    const status = params.status ?? "ACTIVE";

    const rows = await prisma.supplier.findMany({
      where: {
        tenantId: params.tenantId,
        ...(status === "ACTIVE"
          ? { isActive: true }
          : status === "ARCHIVED"
            ? { isActive: false }
            : {}),
        ...(keyword
          ? {
              OR: [
                { code: { contains: keyword } },
                { name: { contains: keyword } },
                { contactName: { contains: keyword } },
                { phoneWhatsapp: { contains: keyword } },
              ],
            }
          : {}),
      },
      include: {
        _count: { select: { purchaseOrders: true } },
      },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      take: 200,
    });

    return rows.map(serializeSupplier);
  },

  async create(params: {
    tenantId: string;
    storeId: string;
    actorUserId: string;
    deviceId: string | null;
    ipAddress?: string | null;
    input: SaveSupplierInput;
  }): Promise<SupplierDTO> {
    const code = (params.input.code?.trim() || generateSupplierCode()).toUpperCase();

    try {
      const created = await prisma.$transaction(async (tx) => {
        const sup = await tx.supplier.create({
          data: {
            tenantId: params.tenantId,
            code,
            name: params.input.name.trim(),
            contactName: params.input.contactName?.trim() || null,
            phoneWhatsapp: params.input.phoneWhatsapp?.trim() || null,
            email: params.input.email?.trim() || null,
            address: params.input.address?.trim() || null,
            notes: params.input.notes?.trim() || null,
            isActive: params.input.isActive ?? true,
          },
          include: {
            _count: { select: { purchaseOrders: true } },
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: params.tenantId,
            storeId: params.storeId,
            actorUserId: params.actorUserId,
            deviceId: params.deviceId,
            action: "SUPPLIER_CREATED",
            entityType: "SUPPLIER",
            entityId: sup.id,
            metadata: JSON.stringify({ code: sup.code, name: sup.name }),
            ipAddress: params.ipAddress ?? null,
          },
        });

        return sup;
      });

      return serializeSupplier(created);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new AppError(
          `Kode pemasok "${code}" sudah digunakan pada toko ini.`,
          409,
        );
      }
      throw error;
    }
  },

  async update(params: {
    tenantId: string;
    storeId: string;
    supplierId: string;
    actorUserId: string;
    deviceId: string | null;
    ipAddress?: string | null;
    input: Partial<SaveSupplierInput>;
  }): Promise<SupplierDTO> {
    const existing = await prisma.supplier.findFirst({
      where: {
        id: params.supplierId,
        tenantId: params.tenantId,
      },
    });

    if (!existing) {
      throw new NotFoundError("Data pemasok tidak ditemukan.");
    }

    const nextCode = params.input.code?.trim()
      ? params.input.code.trim().toUpperCase()
      : existing.code;

    try {
      const updated = await prisma.$transaction(async (tx) => {
        const sup = await tx.supplier.update({
          where: { id: existing.id },
          data: {
            code: nextCode,
            ...(params.input.name !== undefined
              ? { name: params.input.name.trim() }
              : {}),
            ...(params.input.contactName !== undefined
              ? { contactName: params.input.contactName?.trim() || null }
              : {}),
            ...(params.input.phoneWhatsapp !== undefined
              ? { phoneWhatsapp: params.input.phoneWhatsapp?.trim() || null }
              : {}),
            ...(params.input.email !== undefined
              ? { email: params.input.email?.trim() || null }
              : {}),
            ...(params.input.address !== undefined
              ? { address: params.input.address?.trim() || null }
              : {}),
            ...(params.input.notes !== undefined
              ? { notes: params.input.notes?.trim() || null }
              : {}),
            ...(params.input.isActive !== undefined
              ? { isActive: params.input.isActive }
              : {}),
          },
          include: {
            _count: { select: { purchaseOrders: true } },
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: params.tenantId,
            storeId: params.storeId,
            actorUserId: params.actorUserId,
            deviceId: params.deviceId,
            action: "SUPPLIER_UPDATED",
            entityType: "SUPPLIER",
            entityId: sup.id,
            metadata: JSON.stringify({
              code: sup.code,
              name: sup.name,
              isActive: sup.isActive,
            }),
            ipAddress: params.ipAddress ?? null,
          },
        });

        return sup;
      });

      return serializeSupplier(updated);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new AppError(
          `Kode pemasok "${nextCode}" sudah digunakan pada toko ini.`,
          409,
        );
      }
      throw error;
    }
  },
};
