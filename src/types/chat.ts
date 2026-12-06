export type ChatThreadStatus = "OPEN" | "RESOLVED";
export type ChatSenderType = "CUSTOMER" | "STORE";

export interface ChatMessageDTO {
  id: string;
  threadId: string;
  senderType: ChatSenderType;
  senderName: string;
  body: string;
  createdAt: string;
  createdAtJakarta: string;
}

export interface ChatThreadDTO {
  id: string;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  onlineOrderId: string | null;
  orderNumber: string | null;
  orderStatus: string | null;
  customerName: string;
  customerPhone: string;
  status: ChatThreadStatus;
  lastMessageText: string | null;
  lastMessageAt: string;
  lastMessageAtJakarta: string;
  lastSenderType: ChatSenderType | null;
  unreadByStore: number;
  unreadByCustomer: number;
}
