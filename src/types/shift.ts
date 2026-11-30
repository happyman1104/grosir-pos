export type ShiftStatus = "OPEN" | "CLOSED";
export type ShiftCashMovementType = "CASH_IN" | "CASH_OUT";

export interface ShiftCashMovementDTO {
  id: string;
  shiftId: string;
  actorUserId: string;
  actorName: string;
  movementType: ShiftCashMovementType;
  amount: string;
  reason: string;
  occurredAt: string;
  occurredAtJakarta: string;
}

export interface CashierShiftDTO {
  id: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  deviceId: string | null;
  deviceCode: string | null;
  deviceName: string | null;
  openedByUserId: string;
  openedByName: string;
  closedByUserId: string | null;
  closedByName: string | null;
  shiftNumber: string;
  status: ShiftStatus;
  openingCash: string;
  expectedCash: string;
  closingCashActual: string | null;
  cashDifference: string | null;
  totalSalesCount: number;
  voidedSalesCount: number;
  returnsCount: number;
  totalSalesAmount: string;
  cashSalesAmount: string;
  qrisSalesAmount: string;
  transferSalesAmount: string;
  nonCashSalesAmount: string;
  cashRefundsAmount: string;
  nonCashRefundsAmount: string;
  cashInTotal: string;
  cashOutTotal: string;
  openingNotes: string | null;
  closingNotes: string | null;
  openedAt: string;
  openedAtJakarta: string;
  closedAt: string | null;
  closedAtJakarta: string | null;
  cashMovements: ShiftCashMovementDTO[];
}
