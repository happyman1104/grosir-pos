import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { buildChatPreviewText } from "@/features/chat/schemas";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime, nowUtc } from "@/lib/date";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import type {
  ChatMessageDTO,
  ChatSenderType,
  ChatThreadDTO,
  ChatThreadStatus,
} from "@/types/chat";

type ThreadWithRelations = Prisma.ChatThreadGetPayload<{
  include: {
    tenant: { select: { slug: true; name: true } };
    store: { select: { code: true; name: true } };
    onlineOrder: { select: { orderNumber: true; status: true } };
  };
}>;

const THREAD_INCLUDE = {
  tenant: { select: { slug: true, name: true } },
  store: { select: { code: true, name: true } },
  onlineOrder: { select: { orderNumber: true, status: true } },
} satisfies Prisma.ChatThreadInclude;

function serializeThread(row: ThreadWithRelations): ChatThreadDTO {
  return {
    id: row.id,
    tenantId: row.tenantId,
    tenantSlug: row.tenant.slug,
    tenantName: row.tenant.name,
    storeId: row.storeId,
    storeCode: row.store.code,
    storeName: row.store.name,
    onlineOrderId: row.onlineOrderId,
    orderNumber: row.onlineOrder?.orderNumber ?? null,
    orderStatus: row.onlineOrder?.status ?? null,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    status: row.status as ChatThreadStatus,
    lastMessageText: row.lastMessageText,
    lastMessageAt: row.lastMessageAt.toISOString(),
    lastMessageAtJakarta: formatJakartaDateTime(row.lastMessageAt),
    lastSenderType: (row.lastSenderType as ChatSenderType | null) ?? null,
    unreadByStore: row.unreadByStore,
    unreadByCustomer: row.unreadByCustomer,
  };
}

function serializeMessage(row: {
  id: string;
  threadId: string;
  senderType: string;
  senderName: string;
  body: string;
  createdAt: Date;
}): ChatMessageDTO {
  return {
    id: row.id,
    threadId: row.threadId,
    senderType: row.senderType as ChatSenderType,
    senderName: row.senderName,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    createdAtJakarta: formatJakartaDateTime(row.createdAt),
  };
}

export function isOrderPublicTokenValid(
  expectedToken: string,
  providedToken: string | null | undefined,
): boolean {
  const cleanProvided = providedToken?.trim() ?? "";
  if (!expectedToken || !cleanProvided) return false;
  const a = Buffer.from(expectedToken, "utf8");
  const b = Buffer.from(cleanProvided, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export const chatRepository = {
  async getStoreUnreadSummary(params: {
    tenantId: string;
    storeId: string;
  }): Promise<number> {
    const unreadAgg = await prisma.chatThread.aggregate({
      where: {
        tenantId: params.tenantId,
        storeId: params.storeId,
        unreadByStore: { gt: 0 },
      },
      _sum: { unreadByStore: true },
    });
    return unreadAgg._sum.unreadByStore ?? 0;
  },

  async listStoreThreads(params: {
    tenantId: string;
    storeId: string;
    status?: ChatThreadStatus | "ALL";
    search?: string;
    limit?: number;
  }): Promise<{ threads: ChatThreadDTO[]; totalUnread: number }> {
    const keyword = params.search?.trim();

    const [rows, unreadAgg] = await Promise.all([
      prisma.chatThread.findMany({
        where: {
          tenantId: params.tenantId,
          storeId: params.storeId,
          ...(params.status && params.status !== "ALL"
            ? { status: params.status }
            : {}),
          ...(keyword
            ? {
                OR: [
                  { customerName: { contains: keyword } },
                  { customerPhone: { contains: keyword } },
                  { lastMessageText: { contains: keyword } },
                  { onlineOrder: { orderNumber: { contains: keyword } } },
                ],
              }
            : {}),
        },
        include: THREAD_INCLUDE,
        orderBy: [{ lastMessageAt: "desc" }],
        take: params.limit ?? 80,
      }),
      prisma.chatThread.aggregate({
        where: {
          tenantId: params.tenantId,
          storeId: params.storeId,
          unreadByStore: { gt: 0 },
        },
        _sum: { unreadByStore: true },
      }),
    ]);

    return {
      threads: rows.map(serializeThread),
      totalUnread: unreadAgg._sum.unreadByStore ?? 0,
    };
  },

  async getStoreThreadWithMessages(params: {
    tenantId: string;
    storeId: string;
    threadId: string;
    markRead?: boolean;
  }): Promise<{ thread: ChatThreadDTO; messages: ChatMessageDTO[] }> {
    const existing = await prisma.chatThread.findFirst({
      where: {
        id: params.threadId,
        tenantId: params.tenantId,
        storeId: params.storeId,
      },
      include: THREAD_INCLUDE,
    });
    if (!existing) {
      throw new NotFoundError("Percakapan tidak ditemukan.");
    }

    let current = existing;
    if (params.markRead && existing.unreadByStore > 0) {
      current = await prisma.chatThread.update({
        where: { id: existing.id },
        data: { unreadByStore: 0 },
        include: THREAD_INCLUDE,
      });
    }

    const messages = await prisma.chatMessage.findMany({
      where: { threadId: existing.id, tenantId: params.tenantId },
      orderBy: [{ createdAt: "asc" }],
      take: 200,
    });

    return {
      thread: serializeThread(current),
      messages: messages.map(serializeMessage),
    };
  },

  async getOrCreateStoreOrderThread(params: {
    tenantId: string;
    storeId: string;
    orderId: string;
  }): Promise<ChatThreadDTO> {
    const order = await prisma.onlineOrder.findFirst({
      where: {
        id: params.orderId,
        tenantId: params.tenantId,
        storeId: params.storeId,
      },
    });
    if (!order) {
      throw new NotFoundError("Pesanan online tidak ditemukan di cabang ini.");
    }

    const existing = await prisma.chatThread.findUnique({
      where: { onlineOrderId: order.id },
      include: THREAD_INCLUDE,
    });
    if (existing) {
      return serializeThread(existing);
    }

    const created = await prisma.chatThread.create({
      data: {
        tenantId: order.tenantId,
        storeId: order.storeId,
        onlineOrderId: order.id,
        consumerAccountId: order.consumerAccountId,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        status: "OPEN",
        lastMessageAt: nowUtc(),
      },
      include: THREAD_INCLUDE,
    });

    return serializeThread(created);
  },

  async sendStoreMessage(params: {
    tenantId: string;
    storeId: string;
    threadId: string;
    actorUserId: string;
    actorName: string;
    body: string;
  }): Promise<{ thread: ChatThreadDTO; message: ChatMessageDTO }> {
    const now = nowUtc();
    const preview = buildChatPreviewText(params.body);

    const result = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const existing = await tx.chatThread.findFirst({
          where: {
            id: params.threadId,
            tenantId: params.tenantId,
            storeId: params.storeId,
          },
        });
        if (!existing) {
          throw new NotFoundError("Percakapan tidak ditemukan.");
        }

        const msg = await tx.chatMessage.create({
          data: {
            tenantId: params.tenantId,
            threadId: existing.id,
            senderType: "STORE",
            senderUserId: params.actorUserId,
            senderName: params.actorName,
            body: params.body,
            createdAt: now,
          },
        });

        const updatedThread = await tx.chatThread.update({
          where: { id: existing.id },
          data: {
            status: "OPEN",
            lastMessageText: preview,
            lastMessageAt: now,
            lastSenderType: "STORE",
            unreadByStore: 0,
            unreadByCustomer: { increment: 1 },
          },
          include: THREAD_INCLUDE,
        });

        return { thread: updatedThread, message: msg };
      },
    );

    return {
      thread: serializeThread(result.thread),
      message: serializeMessage(result.message),
    };
  },

  async updateStoreThreadStatus(params: {
    tenantId: string;
    storeId: string;
    threadId: string;
    status: ChatThreadStatus;
  }): Promise<ChatThreadDTO> {
    const existing = await prisma.chatThread.findFirst({
      where: {
        id: params.threadId,
        tenantId: params.tenantId,
        storeId: params.storeId,
      },
    });
    if (!existing) {
      throw new NotFoundError("Percakapan tidak ditemukan.");
    }

    const updated = await prisma.chatThread.update({
      where: { id: existing.id },
      data: {
        status: params.status,
        ...(params.status === "RESOLVED" ? { unreadByStore: 0 } : {}),
      },
      include: THREAD_INCLUDE,
    });
    return serializeThread(updated);
  },

  async listConsumerThreads(params: {
    consumerAccountId: string;
  }): Promise<{ threads: ChatThreadDTO[]; totalUnread: number }> {
    const [rows, unreadAgg] = await Promise.all([
      prisma.chatThread.findMany({
        where: { consumerAccountId: params.consumerAccountId },
        include: THREAD_INCLUDE,
        orderBy: [{ lastMessageAt: "desc" }],
        take: 50,
      }),
      prisma.chatThread.aggregate({
        where: {
          consumerAccountId: params.consumerAccountId,
          unreadByCustomer: { gt: 0 },
        },
        _sum: { unreadByCustomer: true },
      }),
    ]);

    return {
      threads: rows.map(serializeThread),
      totalUnread: unreadAgg._sum.unreadByCustomer ?? 0,
    };
  },

  async getOrCreateConsumerStoreThread(params: {
    consumerAccountId: string;
    customerName: string;
    customerPhone: string;
    storeId: string;
    initialBody?: string;
  }): Promise<{ thread: ChatThreadDTO; messages: ChatMessageDTO[] }> {
    const store = await prisma.store.findFirst({
      where: {
        id: params.storeId,
        isActive: true,
        isOnlineEnabled: true,
        tenant: { isActive: true },
      },
      select: { id: true, tenantId: true },
    });
    if (!store) {
      throw new NotFoundError("Cabang toko online tidak ditemukan atau tidak aktif.");
    }

    let thread = await prisma.chatThread.findFirst({
      where: {
        tenantId: store.tenantId,
        storeId: store.id,
        consumerAccountId: params.consumerAccountId,
        onlineOrderId: null,
      },
      include: THREAD_INCLUDE,
    });

    const now = nowUtc();
    if (!thread) {
      thread = await prisma.chatThread.create({
        data: {
          tenantId: store.tenantId,
          storeId: store.id,
          onlineOrderId: null,
          consumerAccountId: params.consumerAccountId,
          customerName: params.customerName,
          customerPhone: params.customerPhone,
          status: "OPEN",
          lastMessageAt: now,
        },
        include: THREAD_INCLUDE,
      });
    }

    if (params.initialBody?.trim()) {
      const sent = await this.sendConsumerMessage({
        consumerAccountId: params.consumerAccountId,
        customerName: params.customerName,
        threadId: thread.id,
        body: params.initialBody.trim(),
      });
      const allMessages = await prisma.chatMessage.findMany({
        where: { threadId: thread.id, tenantId: store.tenantId },
        orderBy: [{ createdAt: "asc" }],
        take: 200,
      });
      return {
        thread: sent.thread,
        messages: allMessages.map(serializeMessage),
      };
    }

    if (thread.unreadByCustomer > 0) {
      thread = await prisma.chatThread.update({
        where: { id: thread.id },
        data: { unreadByCustomer: 0 },
        include: THREAD_INCLUDE,
      });
    }

    const messages = await prisma.chatMessage.findMany({
      where: { threadId: thread.id, tenantId: store.tenantId },
      orderBy: [{ createdAt: "asc" }],
      take: 200,
    });

    return {
      thread: serializeThread(thread),
      messages: messages.map(serializeMessage),
    };
  },

  async getConsumerThreadWithMessages(params: {
    consumerAccountId: string;
    threadId: string;
    markRead?: boolean;
  }): Promise<{ thread: ChatThreadDTO; messages: ChatMessageDTO[] }> {
    const existing = await prisma.chatThread.findFirst({
      where: {
        id: params.threadId,
        consumerAccountId: params.consumerAccountId,
      },
      include: THREAD_INCLUDE,
    });
    if (!existing) {
      throw new NotFoundError("Percakapan tidak ditemukan.");
    }

    let current = existing;
    if (params.markRead && existing.unreadByCustomer > 0) {
      current = await prisma.chatThread.update({
        where: { id: existing.id },
        data: { unreadByCustomer: 0 },
        include: THREAD_INCLUDE,
      });
    }

    const messages = await prisma.chatMessage.findMany({
      where: { threadId: existing.id, tenantId: existing.tenantId },
      orderBy: [{ createdAt: "asc" }],
      take: 200,
    });

    return {
      thread: serializeThread(current),
      messages: messages.map(serializeMessage),
    };
  },

  async sendConsumerMessage(params: {
    consumerAccountId: string;
    customerName: string;
    threadId: string;
    body: string;
  }): Promise<{ thread: ChatThreadDTO; message: ChatMessageDTO }> {
    const now = nowUtc();
    const preview = buildChatPreviewText(params.body);

    const result = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const existing = await tx.chatThread.findFirst({
          where: {
            id: params.threadId,
            consumerAccountId: params.consumerAccountId,
          },
        });
        if (!existing) {
          throw new NotFoundError("Percakapan tidak ditemukan.");
        }

        const msg = await tx.chatMessage.create({
          data: {
            tenantId: existing.tenantId,
            threadId: existing.id,
            senderType: "CUSTOMER",
            senderUserId: null,
            senderName: params.customerName,
            body: params.body,
            createdAt: now,
          },
        });

        const updatedThread = await tx.chatThread.update({
          where: { id: existing.id },
          data: {
            status: "OPEN",
            lastMessageText: preview,
            lastMessageAt: now,
            lastSenderType: "CUSTOMER",
            unreadByCustomer: 0,
            unreadByStore: { increment: 1 },
          },
          include: THREAD_INCLUDE,
        });

        return { thread: updatedThread, message: msg };
      },
    );

    return {
      thread: serializeThread(result.thread),
      message: serializeMessage(result.message),
    };
  },

  async getPublicOrderChat(params: {
    orderNumber: string;
    token?: string | null;
    consumerAccountId?: string | null;
    markRead?: boolean;
  }): Promise<{
    thread: ChatThreadDTO | null;
    messages: ChatMessageDTO[];
  }> {
    const order = await prisma.onlineOrder.findUnique({
      where: { orderNumber: params.orderNumber.trim().toUpperCase() },
    });
    if (!order) {
      throw new NotFoundError("Pesanan tidak ditemukan.");
    }

    const tokenValid = isOrderPublicTokenValid(order.publicToken, params.token);
    const ownerValid =
      Boolean(params.consumerAccountId) &&
      order.consumerAccountId === params.consumerAccountId;

    if (!tokenValid && !ownerValid) {
      throw new ForbiddenError(
        "Akses chat pesanan memerlukan tautan lacak resmi atau akun pembeli pemilik pesanan.",
      );
    }

    const existing = await prisma.chatThread.findUnique({
      where: { onlineOrderId: order.id },
      include: THREAD_INCLUDE,
    });
    if (!existing) {
      return { thread: null, messages: [] };
    }

    let current = existing;
    if (params.markRead && existing.unreadByCustomer > 0) {
      current = await prisma.chatThread.update({
        where: { id: existing.id },
        data: { unreadByCustomer: 0 },
        include: THREAD_INCLUDE,
      });
    }

    const messages = await prisma.chatMessage.findMany({
      where: { threadId: existing.id, tenantId: order.tenantId },
      orderBy: [{ createdAt: "asc" }],
      take: 200,
    });

    return {
      thread: serializeThread(current),
      messages: messages.map(serializeMessage),
    };
  },

  async sendPublicOrderChat(params: {
    orderNumber: string;
    token?: string | null;
    consumerAccountId?: string | null;
    body: string;
  }): Promise<{ thread: ChatThreadDTO; message: ChatMessageDTO }> {
    const order = await prisma.onlineOrder.findUnique({
      where: { orderNumber: params.orderNumber.trim().toUpperCase() },
    });
    if (!order) {
      throw new NotFoundError("Pesanan tidak ditemukan.");
    }

    const tokenValid = isOrderPublicTokenValid(order.publicToken, params.token);
    const ownerValid =
      Boolean(params.consumerAccountId) &&
      order.consumerAccountId === params.consumerAccountId;

    if (!tokenValid && !ownerValid) {
      throw new ForbiddenError(
        "Akses chat pesanan memerlukan tautan lacak resmi atau akun pembeli pemilik pesanan.",
      );
    }

    if (order.status === "CANCELLED") {
      throw new AppError(
        "Pesanan ini sudah dibatalkan sehingga chat baru ditutup.",
        400,
      );
    }

    const now = nowUtc();
    const preview = buildChatPreviewText(params.body);

    const result = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        let thread = await tx.chatThread.findUnique({
          where: { onlineOrderId: order.id },
        });
        if (!thread) {
          thread = await tx.chatThread.create({
            data: {
              tenantId: order.tenantId,
              storeId: order.storeId,
              onlineOrderId: order.id,
              consumerAccountId: order.consumerAccountId,
              customerName: order.customerName,
              customerPhone: order.customerPhone,
              status: "OPEN",
              lastMessageAt: now,
            },
          });
        }

        const msg = await tx.chatMessage.create({
          data: {
            tenantId: order.tenantId,
            threadId: thread.id,
            senderType: "CUSTOMER",
            senderUserId: null,
            senderName: order.customerName,
            body: params.body,
            createdAt: now,
          },
        });

        const updatedThread = await tx.chatThread.update({
          where: { id: thread.id },
          data: {
            status: "OPEN",
            lastMessageText: preview,
            lastMessageAt: now,
            lastSenderType: "CUSTOMER",
            unreadByCustomer: 0,
            unreadByStore: { increment: 1 },
          },
          include: THREAD_INCLUDE,
        });

        return { thread: updatedThread, message: msg };
      },
    );

    return {
      thread: serializeThread(result.thread),
      message: serializeMessage(result.message),
    };
  },
};
