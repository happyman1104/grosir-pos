"use client";

import Decimal from "decimal.js";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Check,
  ClipboardList,
  Clock,
  Crosshair,
  Heart,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  Tag,
  Truck,
  User,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { AmbientMotionToggle } from "@/components/layout/AmbientMotionToggle";
import { InstallShopAppButton } from "@/components/o2o/InstallShopAppButton";
import { LocationPinPicker } from "@/components/o2o/LocationPinPicker";
import { StoreChatDrawer } from "@/components/shop/StoreChatDrawer";
import { StorefrontPromoStrip } from "@/components/shop/StorefrontPromoStrip";
import { resolveEffectiveUnitPrice } from "@/features/inventory/pricing";
import { calculateLoyaltyRedemption } from "@/features/loyalty/calculations";
import { DELIVERY_SLOT_OPTIONS } from "@/features/o2o/delivery-slots";
import { resolveStoreWhatsapp } from "@/features/o2o/calculations";
import {
  calculateHaversineDistanceKm,
  computeDistanceDeliveryFee,
  formatDistanceKm,
  isValidGeoPoint,
  parseCoordinateValue,
  rankStoresByDistance,
} from "@/features/o2o/geo";
import type {
  ConsumerAddressDTO,
  ReorderPayloadDTO,
  VerifiedConsumerContext,
} from "@/types/consumer";
import type {
  DigitalPaymentChannel,
  FulfillmentType,
  PaymentMethod,
} from "@/types/enums";
import type {
  ConsumerTenantLoyaltyDTO,
  VoucherValidationResultDTO,
} from "@/types/loyalty";
import type {
  PublicProductDTO,
  PublicStorefrontResponseDTO,
} from "@/types/o2o";

const REORDER_STORAGE_KEY = "grosirpos_reorder_payload";

interface CartLine {
  key: string; // `${productId}::${productUnitId}`
  productId: string;
  productUnitId: string;
  qty: string;
}

function safeDecimal(value: unknown, fallback = "0"): Decimal {
  try {
    const str = String(value ?? "").trim();
    if (!str) return new Decimal(fallback);
    return new Decimal(str);
  } catch {
    return new Decimal(fallback);
  }
}

function sanitizeCartAgainstProducts(
  rawItems: unknown[],
  products: PublicProductDTO[],
): { items: CartLine[]; adjustedCount: number; removedCount: number } {
  const prodMap = new Map(products.map((p) => [p.id, p]));
  const remainingBaseByProduct = new Map<string, Decimal>();
  for (const p of products) {
    remainingBaseByProduct.set(
      p.id,
      Decimal.max(0, safeDecimal(p.availableQtyBase)),
    );
  }

  // Gabungkan key duplikat terlebih dahulu
  const merged = new Map<
    string,
    { product: PublicProductDTO; unit: PublicProductDTO["units"][number]; qty: Decimal }
  >();
  let adjustedCount = 0;
  let removedCount = 0;

  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") {
      removedCount++;
      continue;
    }
    const candidate = raw as Partial<CartLine>;
    const product =
      typeof candidate.productId === "string"
        ? prodMap.get(candidate.productId)
        : undefined;
    if (!product) {
      removedCount++;
      continue;
    }
    const unit =
      product.units.find((u) => u.id === candidate.productUnitId) ??
      product.units.find((u) => u.isDefaultSaleUnit) ??
      product.units[0];
    if (!unit) {
      removedCount++;
      continue;
    }

    let qty = safeDecimal(candidate.qty);
    if (qty.lte(0)) {
      removedCount++;
      continue;
    }
    if (!product.isWeighable && !qty.isInteger()) {
      qty = qty.floor();
      if (qty.lte(0)) {
        removedCount++;
        continue;
      }
      adjustedCount++;
    }

    const key = `${product.id}::${unit.id}`;
    const prev = merged.get(key);
    if (prev) {
      prev.qty = prev.qty.plus(qty);
    } else {
      merged.set(key, { product, unit, qty });
    }
  }

  const items: CartLine[] = [];
  for (const [key, entry] of merged.entries()) {
    const remBase =
      remainingBaseByProduct.get(entry.product.id) ?? new Decimal(0);
    const factor = safeDecimal(entry.unit.factorToBase, "1");
    if (factor.lte(0)) {
      removedCount++;
      continue;
    }
    const maxInUnit = entry.product.isWeighable
      ? remBase.div(factor).toDecimalPlaces(3, Decimal.ROUND_DOWN)
      : remBase.div(factor).floor();

    if (maxInUnit.lte(0)) {
      removedCount++;
      continue;
    }

    let finalQty = entry.qty;
    if (finalQty.gt(maxInUnit)) {
      finalQty = maxInUnit;
      adjustedCount++;
    }

    const usedBase = finalQty.mul(factor).toDecimalPlaces(3);
    remainingBaseByProduct.set(
      entry.product.id,
      Decimal.max(0, remBase.minus(usedBase)),
    );

    items.push({
      key,
      productId: entry.product.id,
      productUnitId: entry.unit.id,
      qty: finalQty.toString(),
    });
  }

  return { items, adjustedCount, removedCount };
}

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

function PublicStorefrontContent() {
  const params = useParams<{ tenantSlug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const tenantSlug = String(params?.tenantSlug ?? "");
  const initialStoreParam = searchParams.get("storeId") ?? undefined;
  const isReorderFlow = searchParams.get("reorder") === "1";

  const [storefront, setStorefront] =
    useState<PublicStorefrontResponseDTO | null>(null);
  const [selectedStoreId, setSelectedStoreId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reorderNotice, setReorderNotice] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState<string | null>(null);
  const [weighableDrafts, setWeighableDrafts] = useState<
    Record<string, string>
  >({});

  const storefrontAbortRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef(0);
  const reorderHandledRef = useRef(false);
  const hasEditedCustomerRef = useRef(false);

  // Sesi akun pelanggan (opsional) untuk autofill buku alamat
  const [consumer, setConsumer] = useState<VerifiedConsumerContext | null>(
    null,
  );
  const [selectedAddressId, setSelectedAddressId] = useState<string>("MANUAL");
  const [saveAddressToBook, setSaveAddressToBook] = useState(false);
  const [newAddressLabel, setNewAddressLabel] = useState("Rumah");

  // Filter & pilihan satuan per produk
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("SEMUA");
  const [onlyWholesale, setOnlyWholesale] = useState(false);
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [sortBy, setSortBy] = useState<
    "DEFAULT" | "PRICE_ASC" | "PRICE_DESC" | "NAME_ASC"
  >("DEFAULT");
  const [selectedUnitByProduct, setSelectedUnitByProduct] = useState<
    Record<string, string>
  >({});

  // Keranjang lokal per toko + cabang
  const [cart, setCart] = useState<CartLine[]>([]);
  const [showCheckout, setShowCheckout] = useState(false);
  const [showStoreChat, setShowStoreChat] = useState(false);
  const [showTrackLookup, setShowTrackLookup] = useState(false);
  const [trackCodeInput, setTrackCodeInput] = useState("");

  // Form checkout
  const [fulfillmentType, setFulfillmentType] =
    useState<FulfillmentType>("DELIVERY");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [vaBankChannel, setVaBankChannel] =
    useState<Exclude<DigitalPaymentChannel, "QRIS">>("VA_BCA");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryLatitude, setDeliveryLatitude] = useState("");
  const [deliveryLongitude, setDeliveryLongitude] = useState("");
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [userGeoPoint, setUserGeoPoint] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [detectingNearestStore, setDetectingNearestStore] = useState(false);
  const [nearestNotice, setNearestNotice] = useState<string | null>(null);
  const [deliverySlotLabel, setDeliverySlotLabel] = useState(
    DELIVERY_SLOT_OPTIONS[0].label,
  );
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Promo Voucher, Poin Member, & Produk Favorit (Sub-Fase 2A)
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => new Set());
  const [tenantLoyalty, setTenantLoyalty] =
    useState<ConsumerTenantLoyaltyDTO | null>(null);
  const [voucherInput, setVoucherInput] = useState("");
  const [appliedVoucher, setAppliedVoucher] =
    useState<VoucherValidationResultDTO | null>(null);
  const [voucherLoading, setVoucherLoading] = useState(false);
  const [voucherFeedback, setVoucherFeedback] = useState<string | null>(null);
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState(false);

  const applySavedAddress = useCallback((addr: ConsumerAddressDTO) => {
    setSelectedAddressId(addr.id);
    setCustomerName(addr.recipientName);
    setCustomerPhone(addr.recipientPhone);
    setDeliveryAddress(addr.fullAddress);
    setDeliveryLatitude(addr.latitude ? String(Number(addr.latitude)) : "");
    setDeliveryLongitude(addr.longitude ? String(Number(addr.longitude)) : "");
    setDeliveryNotes(addr.notes ?? "");
    setSaveAddressToBook(false);
  }, []);

  // Muat profil & buku alamat pelanggan jika sedang masuk
  useEffect(() => {
    let cancelled = false;
    async function loadConsumer() {
      try {
        const res = await fetch("/api/consumer/auth/me");
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json.success) {
          const ctx = json.data as VerifiedConsumerContext;
          setConsumer(ctx);
          const defaultAddr =
            ctx.addresses.find((a) => a.isDefault) ?? ctx.addresses[0];
          if (defaultAddr && !hasEditedCustomerRef.current) {
            applySavedAddress(defaultAddr);
          } else {
            setCustomerName((prev) => prev || ctx.fullName);
            setCustomerPhone((prev) => prev || ctx.phone);
          }
        }
      } catch {
        // Tamu tidak butuh pesan error
      }
    }
    loadConsumer();
    return () => {
      cancelled = true;
    };
  }, [applySavedAddress]);

  // Muat produk favorit & saldo poin konsumen di toko ini bila sudah login
  useEffect(() => {
    if (!consumer || !tenantSlug) {
      setFavoriteIds(new Set());
      setTenantLoyalty(null);
      return;
    }
    let cancelled = false;
    async function loadConsumerPerks() {
      try {
        const [favRes, loyRes] = await Promise.all([
          fetch(`/api/consumer/favorites?tenantSlug=${encodeURIComponent(tenantSlug)}`),
          fetch(`/api/consumer/loyalty?tenantSlug=${encodeURIComponent(tenantSlug)}`),
        ]);
        const favJson = await favRes.json().catch(() => null);
        const loyJson = await loyRes.json().catch(() => null);
        if (cancelled) return;
        if (favRes.ok && favJson?.success && Array.isArray(favJson.data)) {
          setFavoriteIds(
            new Set(
              favJson.data.map((f: { productId: string }) => f.productId),
            ),
          );
        }
        if (loyRes.ok && loyJson?.success && Array.isArray(loyJson.data)) {
          setTenantLoyalty(loyJson.data[0] ?? null);
        }
      } catch {
        // Abaikan jika gagal memuat data tambahan
      }
    }
    void loadConsumerPerks();
    return () => {
      cancelled = true;
    };
  }, [consumer, tenantSlug]);

  const loadStorefront = useCallback(
    async (storeId?: string, allowReorderCheck = false) => {
      if (!tenantSlug) return;
      const reqId = ++fetchSeqRef.current;
      storefrontAbortRef.current?.abort();
      const controller = new AbortController();
      storefrontAbortRef.current = controller;

      setLoading(true);
      setErrorMsg(null);
      setCartNotice(null);
      try {
        const query = storeId
          ? `?storeId=${encodeURIComponent(storeId)}`
          : "";
        const res = await fetch(
          `/api/public/shops/${encodeURIComponent(tenantSlug)}${query}`,
          { signal: controller.signal },
        );
        const json = await res.json();
        if (reqId !== fetchSeqRef.current) return;
        if (!res.ok || !json.success) {
          setStorefront(null);
          setErrorMsg(
            json.message ?? "Etalase toko tidak dapat dimuat saat ini.",
          );
          return;
        }
        const data = json.data as PublicStorefrontResponseDTO;
        setStorefront(data);
        setSelectedStoreId(data.activeStore.id);
        setSelectedCategory((prev) =>
          prev === "SEMUA" || data.categories.includes(prev) ? prev : "SEMUA",
        );
        setWeighableDrafts({});

        // Set default fulfillment sesuai layanan aktif cabang
        if (data.activeStore.onlineDeliveryEnabled) {
          setFulfillmentType("DELIVERY");
        } else if (data.activeStore.onlinePickupEnabled) {
          setFulfillmentType("PICKUP");
        }

        // Tangani 1-Click Reorder dari halaman /shop/orders jika diminta
        let appliedReorder = false;
        if (
          allowReorderCheck &&
          !reorderHandledRef.current &&
          typeof window !== "undefined"
        ) {
          try {
            const rawReorder =
              window.sessionStorage.getItem(REORDER_STORAGE_KEY);
            if (rawReorder) {
              const parsedReorder = JSON.parse(rawReorder) as ReorderPayloadDTO;
              if (
                parsedReorder.tenantSlug === data.tenant.slug &&
                Array.isArray(parsedReorder.items)
              ) {
                reorderHandledRef.current = true;
                window.sessionStorage.removeItem(REORDER_STORAGE_KEY);
                appliedReorder = true;

                const mappedRaw: CartLine[] = parsedReorder.items.map((ri) => ({
                  key: `${ri.productId}::${ri.productUnitId ?? ""}`,
                  productId: ri.productId,
                  productUnitId: ri.productUnitId ?? "",
                  qty: ri.qty || "1",
                }));
                const sanitized = sanitizeCartAgainstProducts(
                  mappedRaw,
                  data.products,
                );
                const branchRedirected =
                  Boolean(parsedReorder.storeId) &&
                  parsedReorder.storeId !== data.activeStore.id;
                const branchHint = branchRedirected
                  ? ` Cabang asal sedang tidak aktif online, dialihkan ke ${data.activeStore.name}.`
                  : "";

                if (sanitized.items.length > 0) {
                  setCart(sanitized.items);
                  setShowCheckout(true);
                  const changeParts: string[] = [];
                  if (sanitized.removedCount > 0) {
                    changeParts.push(
                      `${sanitized.removedCount} item tidak tersedia/habis`,
                    );
                  }
                  if (sanitized.adjustedCount > 0) {
                    changeParts.push(
                      `${sanitized.adjustedCount} item disesuaikan ke stok terbaru`,
                    );
                  }
                  setReorderNotice(
                    `${sanitized.items.length} item dari pesanan ${parsedReorder.sourceOrderNumber} masuk keranjang${
                      changeParts.length > 0
                        ? ` (${changeParts.join(", ")})`
                        : ""
                    }.${branchHint}`,
                  );
                } else {
                  setCart([]);
                  setReorderNotice(
                    `Seluruh barang pada pesanan ${parsedReorder.sourceOrderNumber} sedang habis atau tidak lagi dijual di ${data.activeStore.name}.${branchHint}`,
                  );
                }

                router.replace(
                  `/shop/${encodeURIComponent(data.tenant.slug)}?storeId=${encodeURIComponent(data.activeStore.id)}`,
                  { scroll: false },
                );
              }
            }
          } catch {
            // Abaikan error parsing sessionStorage
          }
        }

        if (!appliedReorder) {
          // Muat dan validasi ulang keranjang tersimpan terhadap stok terbaru cabang ini
          try {
            const saved = window.localStorage.getItem(
              `grosirpos_cart_${data.tenant.slug}_${data.activeStore.id}`,
            );
            if (saved) {
              const parsed = JSON.parse(saved);
              if (Array.isArray(parsed)) {
                const sanitized = sanitizeCartAgainstProducts(
                  parsed,
                  data.products,
                );
                setCart(sanitized.items);
                if (sanitized.adjustedCount > 0 || sanitized.removedCount > 0) {
                  setCartNotice(
                    `Keranjang Anda diperbarui mengikuti stok terbaru (${sanitized.adjustedCount} jumlah disesuaikan, ${sanitized.removedCount} item habis/nonaktif dihapus).`,
                  );
                }
              } else {
                setCart([]);
              }
            } else {
              setCart([]);
            }
          } catch {
            setCart([]);
          }
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        if (reqId !== fetchSeqRef.current) return;
        setErrorMsg("Tidak dapat terhubung ke server. Periksa koneksi Anda.");
      } finally {
        if (reqId === fetchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [tenantSlug, router],
  );

  useEffect(() => {
    loadStorefront(initialStoreParam, isReorderFlow);
  }, [loadStorefront, initialStoreParam, isReorderFlow]);

  // Simpan keranjang ke localStorage
  useEffect(() => {
    if (!storefront) return;
    try {
      window.localStorage.setItem(
        `grosirpos_cart_${storefront.tenant.slug}_${storefront.activeStore.id}`,
        JSON.stringify(cart),
      );
    } catch {
      // Abaikan jika storage terbatas
    }
  }, [cart, storefront]);

  // Tutup drawer dengan Escape & kunci scroll body saat modal terbuka
  useEffect(() => {
    if (!showCheckout && !showTrackLookup) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setShowCheckout(false);
        setShowTrackLookup(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showCheckout, showTrackLookup]);

  const productMap = useMemo(() => {
    const map = new Map<string, PublicProductDTO>();
    for (const p of storefront?.products ?? []) {
      map.set(p.id, p);
    }
    return map;
  }, [storefront]);

  function getSelectedUnitId(product: PublicProductDTO): string {
    const picked = selectedUnitByProduct[product.id];
    if (picked && product.units.some((u) => u.id === picked)) return picked;
    const availBase = Decimal.max(0, safeDecimal(product.availableQtyBase));
    const def = product.units.find((u) => u.isDefaultSaleUnit);
    if (def && availBase.gte(safeDecimal(def.factorToBase, "1"))) {
      return def.id;
    }
    const firstPurchasable = product.units.find((u) =>
      availBase.gte(safeDecimal(u.factorToBase, "1")),
    );
    return firstPurchasable?.id ?? def?.id ?? product.units[0]?.id ?? "";
  }

  function updateCartQty(
    product: PublicProductDTO,
    unitId: string,
    nextQty: number,
  ) {
    const key = `${product.id}::${unitId}`;
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((item) => item.key !== key));
      return;
    }

    const formatted = product.isWeighable
      ? String(Number(nextQty.toFixed(3)))
      : String(Math.max(1, Math.round(nextQty)));

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.key === key);
      if (idx === -1) {
        return [
          ...prev,
          { key, productId: product.id, productUnitId: unitId, qty: formatted },
        ];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], qty: formatted };
      return next;
    });
  }

  // Hitung rincian keranjang real-time dengan mesin harga grosir yang sama dengan POS
  const computedCart = useMemo(() => {
    if (!storefront) {
      return {
        lines: [] as Array<{
          key: string;
          product: PublicProductDTO;
          unit: PublicProductDTO["units"][number];
          qty: string;
          regularPrice: string;
          unitPrice: string;
          appliedTierLabel: string | null;
          lineTotal: string;
          lineSavings: string;
        }>,
        totalItemsCount: 0,
        subtotal: new Decimal(0),
        wholesaleSavings: new Decimal(0),
        deliveryFee: new Decimal(0),
        isFreeDeliveryApplied: false,
        amountToFreeDelivery: null as Decimal | null,
        grandTotal: new Decimal(0),
      };
    }

    const lines = [];
    let subtotal = new Decimal(0);
    let wholesaleSavings = new Decimal(0);

    for (const c of cart) {
      const product = productMap.get(c.productId);
      if (!product) continue;
      const unit = product.units.find((u) => u.id === c.productUnitId);
      if (!unit) continue;

      const qtyDec = safeDecimal(c.qty);
      if (qtyDec.lte(0)) continue;

      const resolved = resolveEffectiveUnitPrice({
        unit: { id: unit.id, sellPrice: unit.sellPrice },
        qty: qtyDec.toString(),
        priceTiers: product.priceTiers.map((t) => ({
          ...t,
          productId: product.id,
        })),
        storeId: storefront.activeStore.id,
      });

      const regularPrice = new Decimal(unit.sellPrice);
      const lineTotal = resolved.unitPrice
        .mul(qtyDec)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const regularLine = regularPrice
        .mul(qtyDec)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const lineSavings = Decimal.max(
        new Decimal(0),
        regularLine.minus(lineTotal),
      );

      subtotal = subtotal.plus(lineTotal);
      wholesaleSavings = wholesaleSavings.plus(lineSavings);

      lines.push({
        key: c.key,
        product,
        unit,
        qty: qtyDec.toString(),
        regularPrice: regularPrice.toFixed(2),
        unitPrice: resolved.unitPrice.toFixed(2),
        appliedTierLabel: resolved.appliedTierLabel,
        lineTotal: lineTotal.toFixed(2),
        lineSavings: lineSavings.toFixed(2),
      });
    }

    const storeLat = parseCoordinateValue(storefront.activeStore.latitude);
    const storeLng = parseCoordinateValue(storefront.activeStore.longitude);
    const buyerLat = parseCoordinateValue(deliveryLatitude);
    const buyerLng = parseCoordinateValue(deliveryLongitude);

    const distanceKm =
      fulfillmentType === "DELIVERY" &&
      isValidGeoPoint(storeLat, storeLng) &&
      isValidGeoPoint(buyerLat, buyerLng)
        ? calculateHaversineDistanceKm(
            storeLat as number,
            storeLng as number,
            buyerLat as number,
            buyerLng as number,
          )
        : null;

    const deliveryResult = computeDistanceDeliveryFee({
      fulfillmentType,
      subtotal: subtotal.toFixed(2),
      baseDeliveryFee: storefront.activeStore.deliveryFee,
      deliveryFeePerKm: storefront.activeStore.deliveryFeePerKm,
      maxDeliveryRadiusKm: storefront.activeStore.maxDeliveryRadiusKm,
      freeDeliveryMinAmount: storefront.activeStore.freeDeliveryMinAmount,
      distanceKm,
    });

    const freeThresholdDec = storefront.activeStore.freeDeliveryMinAmount
      ? new Decimal(storefront.activeStore.freeDeliveryMinAmount)
      : null;
    const amountToFreeDelivery =
      fulfillmentType === "DELIVERY" &&
      freeThresholdDec &&
      freeThresholdDec.gt(0) &&
      !deliveryResult.isFreeDelivery &&
      subtotal.lt(freeThresholdDec)
        ? freeThresholdDec.minus(subtotal).toDecimalPlaces(2)
        : null;

    const grandTotal = subtotal.plus(deliveryResult.fee).toDecimalPlaces(2);

    return {
      lines,
      totalItemsCount: lines.length,
      subtotal,
      wholesaleSavings,
      deliveryFee: deliveryResult.fee,
      isFreeDeliveryApplied: deliveryResult.isFreeDelivery,
      amountToFreeDelivery,
      distanceKm: deliveryResult.distanceKm,
      isDistanceBased: deliveryResult.isDistanceBased,
      outOfRange: deliveryResult.outOfRange,
      maxDeliveryRadiusKm: deliveryResult.maxDeliveryRadiusKm,
      grandTotal,
    };
  }, [cart, storefront, productMap, fulfillmentType, deliveryLatitude, deliveryLongitude]);

  const storeDistanceMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!storefront || !userGeoPoint) return map;
    const { ranked } = rankStoresByDistance(
      userGeoPoint.lat,
      userGeoPoint.lng,
      storefront.stores,
    );
    for (const item of ranked) {
      if (item.distanceKm !== null) {
        map.set(item.store.id, item.distanceKm);
      }
    }
    return map;
  }, [storefront, userGeoPoint]);

  const hasAnyStoreCoordinates = useMemo(
    () =>
      Boolean(
        storefront?.stores.some((s) =>
          isValidGeoPoint(
            parseCoordinateValue(s.latitude),
            parseCoordinateValue(s.longitude),
          ),
        ),
      ),
    [storefront],
  );

  function handleDetectNearestBranch() {
    if (!storefront) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setNearestNotice("Browser tidak mendukung deteksi lokasi GPS.");
      return;
    }

    setDetectingNearestStore(true);
    setNearestNotice(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setUserGeoPoint({ lat, lng });

        if (!deliveryLatitude && !deliveryLongitude) {
          setDeliveryLatitude(String(lat));
          setDeliveryLongitude(String(lng));
        }

        const { nearest } = rankStoresByDistance(lat, lng, storefront.stores);
        setDetectingNearestStore(false);

        if (!nearest || nearest.distanceKm === null) {
          setNearestNotice("Belum ada cabang yang mengatur titik koordinat GPS.");
          return;
        }

        const distLabel = formatDistanceKm(nearest.distanceKm);
        if (nearest.store.id !== storefront.activeStore.id) {
          loadStorefront(nearest.store.id, false);
          router.replace(
            `/shop/${encodeURIComponent(storefront.tenant.slug)}?storeId=${encodeURIComponent(nearest.store.id)}`,
            { scroll: false },
          );
          setNearestNotice(
            `Dialihkan ke cabang terdekat: ${nearest.store.name} (${distLabel} dari lokasi Anda).`,
          );
        } else {
          setNearestNotice(
            `Anda sudah berada di cabang terdekat: ${nearest.store.name} (${distLabel}).`,
          );
        }
      },
      (err) => {
        setDetectingNearestStore(false);
        if (err.code === err.PERMISSION_DENIED) {
          setNearestNotice(
            "Izin akses lokasi ditolak browser. Aktifkan izin lokasi untuk mendeteksi cabang terdekat.",
          );
        } else {
          setNearestNotice(
            "Gagal mendeteksi lokasi GPS saat ini. Silakan pilih cabang secara manual.",
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 30000,
      },
    );
  }

  const usedBaseByProduct = useMemo(() => {
    const map = new Map<string, Decimal>();
    for (const line of computedCart.lines) {
      const prev = map.get(line.product.id) ?? new Decimal(0);
      const lineBase = safeDecimal(line.qty).mul(
        safeDecimal(line.unit.factorToBase, "1"),
      );
      map.set(line.product.id, prev.plus(lineBase));
    }
    return map;
  }, [computedCart.lines]);

  const filteredProducts = useMemo(() => {
    if (!storefront) return [];
    const q = search.trim().toLowerCase();
    const list = storefront.products.filter((p) => {
      if (selectedCategory !== "SEMUA" && p.category !== selectedCategory) {
        return false;
      }
      if (onlyWholesale && p.priceTiers.length === 0) {
        return false;
      }
      if (onlyFavorites && !favoriteIds.has(p.id)) {
        return false;
      }
      if (onlyInStock && !p.inStock) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });

    if (sortBy === "NAME_ASC") {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, "id"));
    }
    if (sortBy === "PRICE_ASC" || sortBy === "PRICE_DESC") {
      const getBaseDisplayPrice = (prod: PublicProductDTO) => {
        const def =
          prod.units.find((u) => u.isDefaultSaleUnit) ?? prod.units[0];
        return Number(def?.sellPrice ?? 0);
      };
      return [...list].sort((a, b) =>
        sortBy === "PRICE_ASC"
          ? getBaseDisplayPrice(a) - getBaseDisplayPrice(b)
          : getBaseDisplayPrice(b) - getBaseDisplayPrice(a),
      );
    }
    return list;
  }, [
    storefront,
    search,
    selectedCategory,
    onlyWholesale,
    onlyFavorites,
    favoriteIds,
    onlyInStock,
    sortBy,
  ]);

  const voucherDiscountDec = useMemo(() => {
    if (!appliedVoucher?.valid) return new Decimal(0);
    return safeDecimal(appliedVoucher.discountAmount);
  }, [appliedVoucher]);

  const loyaltyPreview = useMemo(() => {
    if (!useLoyaltyPoints || !tenantLoyalty || !tenantLoyalty.loyaltyEnabled) {
      return { pointsUsed: 0, discountAmount: new Decimal(0) };
    }
    const maxRedeemable = Decimal.max(
      new Decimal(0),
      computedCart.grandTotal.minus(voucherDiscountDec),
    );
    return calculateLoyaltyRedemption({
      loyaltyEnabled: tenantLoyalty.loyaltyEnabled,
      requestedPoints: tenantLoyalty.pointsBalance,
      availablePoints: tenantLoyalty.pointsBalance,
      pointValueRupiah: tenantLoyalty.loyaltyPointValue,
      maxRedeemableAmount: maxRedeemable,
    });
  }, [
    useLoyaltyPoints,
    tenantLoyalty,
    computedCart.grandTotal,
    voucherDiscountDec,
  ]);

  const finalPayableTotal = useMemo(() => {
    return Decimal.max(
      new Decimal(0),
      computedCart.grandTotal
        .minus(voucherDiscountDec)
        .minus(loyaltyPreview.discountAmount),
    ).toDecimalPlaces(2);
  }, [computedCart.grandTotal, voucherDiscountDec, loyaltyPreview.discountAmount]);

  async function handleValidateVoucher(codeToCheck: string) {
    if (!storefront) return;
    const clean = codeToCheck.trim().toUpperCase();
    setVoucherInput(clean);
    setVoucherFeedback(null);
    if (!clean) {
      setAppliedVoucher(null);
      return;
    }
    setVoucherLoading(true);
    try {
      const res = await fetch(
        `/api/public/shops/${encodeURIComponent(storefront.tenant.slug)}/vouchers/validate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: clean,
            subtotal: computedCart.subtotal.toFixed(2),
            deliveryFee: computedCart.deliveryFee.toFixed(2),
            fulfillmentType,
          }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setAppliedVoucher(null);
        setVoucherFeedback(json?.message ?? "Gagal memvalidasi voucher.");
        return;
      }
      const data = json.data as VoucherValidationResultDTO;
      setAppliedVoucher(data.valid ? data : null);
      setVoucherFeedback(data.message);
    } catch {
      setVoucherFeedback("Gagal terhubung ke server untuk cek voucher.");
    } finally {
      setVoucherLoading(false);
    }
  }

  async function handleToggleFavorite(productId: string) {
    if (!consumer) {
      setCartNotice("Masuk akun pembeli untuk menyimpan produk favorit.");
      return;
    }
    if (!storefront) return;
    try {
      const res = await fetch("/api/consumer/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug: storefront.tenant.slug,
          productId,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        const isFav = Boolean(json.data?.isFavorited);
        setFavoriteIds((prev) => {
          const next = new Set(prev);
          if (isFav) next.add(productId);
          else next.delete(productId);
          return next;
        });
      }
    } catch {
      // Abaikan gangguan jaringan sementara
    }
  }

  async function handleCheckoutSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submittingOrder || !storefront || computedCart.lines.length === 0) {
      return;
    }

    setSubmittingOrder(true);
    setCheckoutError(null);
    try {
      const res = await fetch(
        `/api/public/shops/${encodeURIComponent(storefront.tenant.slug)}/orders`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            storeId: storefront.activeStore.id,
            fulfillmentType,
            paymentMethod,
            paymentChannel:
              paymentMethod === "QRIS"
                ? "QRIS"
                : paymentMethod === "TRANSFER"
                  ? vaBankChannel
                  : null,
            customerName,
            customerPhone,
            deliveryAddress:
              fulfillmentType === "DELIVERY" ? deliveryAddress : "",
            deliveryLatitude:
              fulfillmentType === "DELIVERY" && deliveryLatitude.trim()
                ? deliveryLatitude.trim()
                : null,
            deliveryLongitude:
              fulfillmentType === "DELIVERY" && deliveryLongitude.trim()
                ? deliveryLongitude.trim()
                : null,
            deliveryNotes,
            deliverySlotLabel,
            voucherCode: appliedVoucher?.valid ? appliedVoucher.voucher?.code ?? "" : "",
            redeemPoints: loyaltyPreview.pointsUsed,
            items: computedCart.lines.map((line) => ({
              productId: line.product.id,
              productUnitId: line.unit.id,
              qty: line.qty,
            })),
          }),
        },
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setCheckoutError(
          json.issues?.[0]?.message ??
            json.message ??
            "Pesanan gagal dikirim. Periksa kembali data Anda.",
        );
        return;
      }

      const order = json.data;

      // Simpan alamat baru ke Buku Alamat bila pelanggan memilih opsi simpan
      if (
        consumer &&
        fulfillmentType === "DELIVERY" &&
        saveAddressToBook &&
        selectedAddressId === "MANUAL"
      ) {
        try {
          await fetch("/api/consumer/addresses", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              label: newAddressLabel.trim() || "Rumah",
              recipientName: customerName,
              recipientPhone: customerPhone,
              fullAddress: deliveryAddress,
              latitude: deliveryLatitude.trim() || null,
              longitude: deliveryLongitude.trim() || null,
              notes: deliveryNotes.trim() || null,
              isDefault: consumer.addresses.length === 0,
            }),
          });
        } catch {
          // Pesanan tetap dilanjutkan meskipun simpan alamat gagal
        }
      }

      setCart([]);
      setShowCheckout(false);
      const tokenQuery = order.publicToken
        ? `?t=${encodeURIComponent(order.publicToken)}`
        : "";
      router.push(
        `/track/${encodeURIComponent(order.orderNumber)}${tokenQuery}`,
      );
    } catch {
      setCheckoutError("Gagal terhubung ke server. Silakan coba lagi.");
    } finally {
      setSubmittingOrder(false);
    }
  }

  function handleTrackLookupSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = trackCodeInput.trim().toUpperCase();
    if (!cleaned) return;
    setShowTrackLookup(false);
    router.push(`/track/${encodeURIComponent(cleaned)}`);
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-grosir-canvas px-4 py-12">
        <div className="mx-auto max-w-6xl space-y-5">
          <div className="skeleton-bar h-36 w-full rounded-2xl" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="skeleton-bar h-64 rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (errorMsg || !storefront) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-grosir-canvas px-4 py-12 text-ink">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-7 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-copper-tint text-copper-ink">
            <Store className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-xl font-extrabold text-ink">
            Etalase Belum Tersedia
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            {errorMsg ?? "Toko yang Anda tuju tidak ditemukan."}
          </p>
          <Link
            href="/shop"
            className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-pine px-5 text-xs font-extrabold text-white transition hover:bg-pine-deep"
          >
            Kembali ke Daftar Toko
          </Link>
        </div>
      </div>
    );
  }

  const activeStore = storefront.activeStore;
  const loginRedirectTarget = `/shop/${storefront.tenant.slug}?storeId=${activeStore.id}`;
  const storeWaNormalized = resolveStoreWhatsapp({
    storeOnlineWhatsapp: activeStore.onlineWhatsapp,
    storePhone: activeStore.phone,
    tenantPhone: storefront.tenant.phone,
  }).normalized;
  const minOrderDec = new Decimal(activeStore.minOrderAmount || "0");
  const deliveryBelowMin =
    fulfillmentType === "DELIVERY" && computedCart.subtotal.lt(minOrderDec);

  return (
    <div className="min-h-screen overflow-x-clip bg-grosir-canvas pb-36 text-ink md:pb-28">
      <a href="#etalase-katalog" className="skip-link">
        Lompat ke daftar produk
      </a>

      {/* Header Sticky Deep Pine */}
      <header className="sticky top-0 z-30 border-b border-pine-deep bg-pine text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/shop"
              aria-label="Kembali ke daftar toko"
              title="Kembali ke daftar toko"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display truncate text-sm font-extrabold leading-tight text-white sm:text-base">
                  {storefront.tenant.name}
                </span>
                {(storefront.ratingSummary?.reviewCount ?? 0) > 0 && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#f7d277]">
                    <Star className="h-3 w-3 fill-[#f7d277] text-[#f7d277]" aria-hidden="true" />
                    {storefront.ratingSummary?.averageRating.toFixed(1)} (
                    {storefront.ratingSummary?.reviewCount})
                  </span>
                )}
              </div>
              <div className="truncate text-[11px] font-semibold text-[#d8ede4]">
                [{activeStore.code}] {activeStore.name}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {storefront.stores.length > 1 && (
              <select
                aria-label="Pilih cabang toko"
                value={selectedStoreId}
                onChange={(e) => {
                  const nextStoreId = e.target.value;
                  loadStorefront(nextStoreId, false);
                  router.replace(
                    `/shop/${encodeURIComponent(storefront.tenant.slug)}?storeId=${encodeURIComponent(nextStoreId)}`,
                    { scroll: false },
                  );
                }}
                className="min-h-11 max-w-32 rounded-xl border border-white/20 bg-pine-deep px-2 text-xs font-bold text-white focus-visible:outline-white sm:max-w-none sm:px-2.5"
              >
                {storefront.stores.map((st) => {
                  const dist = storeDistanceMap.get(st.id);
                  return (
                    <option key={st.id} value={st.id}>
                      [{st.code}] {st.name}
                      {dist !== undefined ? ` (${formatDistanceKm(dist)})` : ""}
                    </option>
                  );
                })}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowTrackLookup(true)}
              className="hidden min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white md:inline-flex"
            >
              <Package className="h-4 w-4" aria-hidden="true" />
              <span>Lacak</span>
            </button>

            <Link
              href="/shop/orders"
              className="hidden min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white md:inline-flex"
            >
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
              <span>Pesanan</span>
              {consumer && consumer.activeOrdersCount > 0 && (
                <span className="rounded-md bg-copper px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                  {consumer.activeOrdersCount}
                </span>
              )}
            </Link>

            <Link
              href={
                consumer
                  ? "/shop/account"
                  : `/shop/login?redirect=${encodeURIComponent(loginRedirectTarget)}`
              }
              className="hidden min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white md:inline-flex"
            >
              <User className="h-4 w-4 text-[#f3b699]" aria-hidden="true" />
              <span>
                {consumer ? consumer.fullName.split(" ")[0] : "Masuk"}
              </span>
            </Link>

            <InstallShopAppButton tenantName={storefront.tenant.name} />

            <AmbientMotionToggle variant="dark" compact />

            <button
              type="button"
              onClick={() => setShowCheckout(true)}
              className="relative hidden min-h-11 items-center gap-2 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover focus-visible:outline-white md:inline-flex"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              <span>Keranjang</span>
              {computedCart.totalItemsCount > 0 && (
                <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-copper-ink">
                  {computedCart.totalItemsCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Banner Editorial Toko */}
      <section className="relative overflow-hidden border-b border-pine-deep bg-pine text-white">
        <Image
          src="/images/grosir-ledger-bg.jpg"
          alt=""
          width={1408}
          height={768}
          priority
          sizes="100vw"
          className="hero-art-drift pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-35"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#0b3b2e]/96 via-[#0b3b2e]/88 to-[#0b3b2e]/70"
        />

        <div className="relative z-10 mx-auto flex max-w-6xl flex-col justify-between gap-4 px-4 py-6 sm:px-6 sm:py-8 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-bold text-[#f3b699]">
              <span>ETALASE RESMI</span>
              <span aria-hidden="true">·</span>
              <span>STOK LANGSUNG KASIR</span>
            </div>
            <h1 className="font-display mt-1.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {storefront.tenant.tagline || storefront.tenant.name}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-[#d8ede4]">
              {(activeStore.address || storefront.tenant.address) && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin
                    className="h-3.5 w-3.5 shrink-0 text-[#f3b699]"
                    aria-hidden="true"
                  />
                  <span>
                    {activeStore.address || storefront.tenant.address}
                  </span>
                </span>
              )}
              {storefront.tenant.operatingHours && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock
                    className="h-3.5 w-3.5 shrink-0 text-[#f3b699]"
                    aria-hidden="true"
                  />
                  <span>{storefront.tenant.operatingHours}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeStore.onlineDeliveryEnabled && (
              <div className="rounded-xl border border-white/15 bg-pine-deep/85 px-3.5 py-2 text-xs">
                <div className="flex items-center gap-1.5 font-extrabold text-white">
                  <Truck
                    className="h-3.5 w-3.5 text-[#f3b699]"
                    aria-hidden="true"
                  />
                  <span>
                    {Number(activeStore.deliveryFee) === 0 &&
                    Number(activeStore.deliveryFeePerKm) === 0
                      ? "Gratis Ongkir Kurir Toko"
                      : Number(activeStore.deliveryFeePerKm) > 0
                        ? `Ongkir ${formatRupiah(activeStore.deliveryFee)} + ${formatRupiah(activeStore.deliveryFeePerKm)}/km`
                        : `Ongkir ${formatRupiah(activeStore.deliveryFee)}`}
                  </span>
                </div>
                {activeStore.maxDeliveryRadiusKm && (
                  <div className="mt-0.5 text-[11px] text-[#f3b699]">
                    Jangkauan antar maks. {Number(activeStore.maxDeliveryRadiusKm)} km
                  </div>
                )}
                {activeStore.freeDeliveryMinAmount &&
                  (Number(activeStore.deliveryFee) > 0 ||
                    Number(activeStore.deliveryFeePerKm) > 0) && (
                    <div className="mt-0.5 text-[11px] text-[#d8ede4]">
                      Gratis ongkir belanja &ge;{" "}
                      {formatRupiah(activeStore.freeDeliveryMinAmount)}
                    </div>
                  )}
              </div>
            )}

            {hasAnyStoreCoordinates && (
              <button
                type="button"
                onClick={handleDetectNearestBranch}
                disabled={detectingNearestStore}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 bg-pine-deep/90 px-3.5 text-xs font-extrabold text-white transition hover:bg-white/15 focus-visible:outline-white disabled:opacity-60"
              >
                {detectingNearestStore ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#f3b699]" aria-hidden="true" />
                ) : (
                  <Crosshair className="h-4 w-4 text-[#f3b699]" aria-hidden="true" />
                )}
                <span>
                  {detectingNearestStore
                    ? "Mendeteksi GPS..."
                    : storeDistanceMap.has(activeStore.id)
                      ? `${formatDistanceKm(storeDistanceMap.get(activeStore.id))} dari Anda`
                      : storefront.stores.length > 1
                        ? "Cabang Terdekat"
                        : "Cek Jarak Saya"}
                </span>
              </button>
            )}

            {activeStore.onlinePickupEnabled && (
              <div className="rounded-xl border border-white/15 bg-pine-deep/85 px-3.5 py-2 text-xs font-extrabold text-white">
                <span className="inline-flex items-center gap-1.5">
                  <ShoppingBag
                    className="h-3.5 w-3.5 text-[#f3b699]"
                    aria-hidden="true"
                  />
                  <span>Bisa Ambil di Toko</span>
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowStoreChat(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-extrabold text-pine transition hover:bg-canvas focus-visible:outline-white"
            >
              <MessageCircle className="h-4 w-4 text-copper" aria-hidden="true" />
              <span>Chat Toko</span>
            </button>

            {storeWaNormalized && (
              <a
                href={`https://wa.me/${storeWaNormalized}?text=${encodeURIComponent(`Halo ${storefront.tenant.name} (${activeStore.name}), saya ingin bertanya tentang produk di etalase online.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>WA</span>
              </a>
            )}
          </div>
        </div>
        {nearestNotice && (
          <div className="relative z-10 border-t border-white/15 bg-pine-deep/90 px-4 py-2 text-xs font-semibold text-[#f3e5d0] sm:px-6">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#f3b699]" aria-hidden="true" />
                {nearestNotice}
              </span>
              <button
                type="button"
                onClick={() => setNearestNotice(null)}
                className="text-[11px] font-bold text-white/80 hover:text-white"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Filter Pencarian & Kategori */}
      <main
        id="etalase-katalog"
        tabIndex={-1}
        className="mx-auto max-w-6xl space-y-5 px-3 py-5 sm:px-6"
      >
        {reorderNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-pine-tint px-4 py-3 text-xs font-bold text-pine"
          >
            <span>{reorderNotice}</span>
            <button
              type="button"
              aria-label="Tutup pemberitahuan"
              onClick={() => setReorderNotice(null)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
        {cartNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-[#e6cbbd] bg-copper-tint px-4 py-3 text-xs font-bold text-copper-ink"
          >
            <span>{cartNotice}</span>
            <button
              type="button"
              aria-label="Tutup pemberitahuan keranjang"
              onClick={() => setCartNotice(null)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <StorefrontPromoStrip
          vouchers={storefront.publicVouchers ?? []}
          appliedVoucherCode={
            appliedVoucher?.valid ? (appliedVoucher.voucher?.code ?? null) : null
          }
          onSelectVoucher={(code) => {
            setVoucherInput(code);
            if (computedCart.lines.length > 0) {
              void handleValidateVoucher(code);
              setShowCheckout(true);
            } else {
              setCartNotice(
                `Voucher "${code}" dipilih. Tambahkan produk ke keranjang lalu buka keranjang untuk memakai promo.`,
              );
            }
          }}
        />
        <div className="space-y-3 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-4">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
                aria-label="Cari produk di etalase"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari beras, minyak goreng, mie instan, gula..."
                className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2] pr-4 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-pine focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={onlyWholesale}
                onClick={() => setOnlyWholesale((prev) => !prev)}
                className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-extrabold transition ${
                  onlyWholesale
                    ? "border-copper bg-copper text-white"
                    : "border-canvas-border bg-white text-ink hover:border-pine"
                }`}
              >
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Harga Grosir</span>
              </button>

              {consumer && (
                <button
                  type="button"
                  aria-pressed={onlyFavorites}
                  onClick={() => setOnlyFavorites((prev) => !prev)}
                  className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-extrabold transition ${
                    onlyFavorites
                      ? "border-red-600 bg-red-600 text-white"
                      : "border-canvas-border bg-white text-ink hover:border-red-400"
                  }`}
                >
                  <Heart
                    className={`h-3.5 w-3.5 ${onlyFavorites ? "fill-white" : ""}`}
                    aria-hidden="true"
                  />
                  <span>Favorit ({favoriteIds.size})</span>
                </button>
              )}

              <button
                type="button"
                aria-pressed={onlyInStock}
                onClick={() => setOnlyInStock((prev) => !prev)}
                className={`inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border px-3.5 text-xs font-extrabold transition ${
                  onlyInStock
                    ? "border-pine bg-pine text-white"
                    : "border-canvas-border bg-white text-ink hover:border-pine"
                }`}
              >
                Stok Tersedia
              </button>

              <select
                aria-label="Urutkan produk"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as
                      | "DEFAULT"
                      | "PRICE_ASC"
                      | "PRICE_DESC"
                      | "NAME_ASC",
                  )
                }
                className="min-h-11 rounded-xl border border-canvas-border bg-[#faf7f2] px-3 text-xs font-bold text-ink focus:border-pine"
              >
                <option value="DEFAULT">Urutan Bawaan</option>
                <option value="PRICE_ASC">Harga Terendah</option>
                <option value="PRICE_DESC">Harga Tertinggi</option>
                <option value="NAME_ASC">Nama A sampai Z</option>
              </select>
            </div>
          </div>

          {/* Chip Kategori Horizontal Scrollable */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {["SEMUA", ...storefront.categories].map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-11 shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                    active
                      ? "bg-pine text-white"
                      : "border border-canvas-border bg-[#faf7f2] text-ink hover:border-pine"
                  }`}
                >
                  {cat === "SEMUA" ? "Semua Produk" : cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Grid Katalog Produk */}
        {filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-canvas-border bg-white p-10 text-center">
            <Package
              className="mx-auto h-10 w-10 text-ink-muted"
              aria-hidden="true"
            />
            <h2 className="font-display mt-3 text-base font-extrabold text-ink">
              Produk tidak ditemukan
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Coba kata kunci lain atau pilih kategori &ldquo;Semua Produk&rdquo;.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredProducts.map((product) => {
              const activeUnitId = getSelectedUnitId(product);
              const activeUnit =
                product.units.find((u) => u.id === activeUnitId) ??
                product.units[0];
              const cartKey = `${product.id}::${activeUnit.id}`;
              const inCart = cart.find((c) => c.key === cartKey);
              const cartQtyNum = Number(inCart?.qty ?? "0");

              // Cek tier grosir untuk unit terpilih (hormati prioritas tier spesifik cabang)
              const storeScopedUnitTiers = product.priceTiers.filter(
                (t) =>
                  t.storeId === activeStore.id &&
                  (!t.productUnitId || t.productUnitId === activeUnit.id),
              );
              const effectiveUnitTiers =
                storeScopedUnitTiers.length > 0
                  ? storeScopedUnitTiers
                  : product.priceTiers.filter(
                      (t) =>
                        !t.storeId &&
                        (!t.productUnitId || t.productUnitId === activeUnit.id),
                    );
              const hasOtherUnitWholesale =
                effectiveUnitTiers.length === 0 && product.priceTiers.length > 0;

              // Hitung stok maksimal dalam satuan terpilih (mengurangi satuan lain di keranjang)
              const availBase = Decimal.max(
                0,
                safeDecimal(product.availableQtyBase),
              );
              const factor = safeDecimal(activeUnit.factorToBase, "1");
              const inCartQtyBase = inCart
                ? safeDecimal(inCart.qty).mul(factor)
                : new Decimal(0);
              const usedByOtherUnitsBase = Decimal.max(
                0,
                (usedBaseByProduct.get(product.id) ?? new Decimal(0)).minus(
                  inCartQtyBase,
                ),
              );
              const remainingBaseForUnit = Decimal.max(
                0,
                availBase.minus(usedByOtherUnitsBase),
              );
              const maxInUnit = product.isWeighable
                ? remainingBaseForUnit
                    .div(factor)
                    .toDecimalPlaces(2, Decimal.ROUND_DOWN)
                : remainingBaseForUnit.div(factor).floor();
              const canBuyUnit = maxInUnit.gt(0);

              const liveResolved = resolveEffectiveUnitPrice({
                unit: { id: activeUnit.id, sellPrice: activeUnit.sellPrice },
                qty: cartQtyNum > 0 ? String(cartQtyNum) : "1",
                priceTiers: product.priceTiers.map((t) => ({
                  ...t,
                  productId: product.id,
                })),
                storeId: activeStore.id,
              });

              const currentEffectiveQty = cartQtyNum > 0 ? cartQtyNum : 1;
              const nextTier =
                effectiveUnitTiers
                  .filter(
                    (t) =>
                      Number(t.minQty) > currentEffectiveQty &&
                      new Decimal(t.price).lt(liveResolved.unitPrice),
                  )
                  .sort((a, b) => Number(a.minQty) - Number(b.minQty))[0] ?? null;

              return (
                <article
                  key={product.id}
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs transition hover:border-pine/50"
                >
                  <div>
                    {/* Area Foto Produk */}
                    <div className="relative aspect-4/3 w-full overflow-hidden border-b border-canvas-border bg-[#faf7f2]">
                      <button
                        type="button"
                        aria-label={
                          favoriteIds.has(product.id)
                            ? `Hapus ${product.name} dari favorit`
                            : `Simpan ${product.name} ke favorit`
                        }
                        onClick={() => void handleToggleFavorite(product.id)}
                        className="absolute top-2 right-2 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/70 bg-white/90 text-slate-600 shadow-xs backdrop-blur-xs transition hover:scale-105 hover:text-red-600"
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            favoriteIds.has(product.id)
                              ? "fill-red-600 text-red-600"
                              : ""
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {product.imageUrl ? (
                        <Image
                          src={product.imageUrl}
                          alt={product.name}
                          fill
                          unoptimized
                          sizes="(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-linear-to-br from-[#ebe5d8] to-[#f5f2eb] p-4 text-center">
                          <span className="font-display text-3xl font-extrabold text-pine/80">
                            {product.name.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="mt-1 text-[11px] font-bold text-ink-muted">
                            {product.category}
                          </span>
                        </div>
                      )}

                      <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1">
                        <span className="rounded-lg bg-white/95 px-2 py-0.5 text-[10px] font-extrabold text-ink shadow-2xs">
                          {product.category}
                        </span>
                        {product.priceTiers.length > 0 && (
                          <span className="rounded-lg bg-copper px-2 py-0.5 text-[10px] font-extrabold text-white shadow-2xs">
                            Harga Grosir
                          </span>
                        )}
                      </div>

                      {!canBuyUnit && (
                        <div className="absolute inset-0 flex items-center justify-center bg-ink/55">
                          <span className="rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold text-ink">
                            {availBase.gt(0) ? "Pilih Satuan Lain" : "Stok Habis"}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Informasi Produk & Pilih Satuan */}
                    <div className="p-4">
                      <h2 className="line-clamp-2 min-h-10 text-sm font-extrabold leading-snug text-ink">
                        {product.name}
                      </h2>
                      {product.description && (
                        <p className="mt-1 line-clamp-1 text-[11px] text-ink-muted">
                          {product.description}
                        </p>
                      )}

                      {/* Pemilih Satuan Multi-Unit */}
                      {product.units.length > 1 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {product.units.map((u) => {
                            const picked = u.id === activeUnit.id;
                            const unitInCart = cart.find(
                              (c) => c.key === `${product.id}::${u.id}`,
                            );
                            return (
                              <button
                                key={u.id}
                                type="button"
                                aria-pressed={picked}
                                onClick={() =>
                                  setSelectedUnitByProduct((prev) => ({
                                    ...prev,
                                    [product.id]: u.id,
                                  }))
                                }
                                className={`min-h-11 rounded-lg border px-3 text-[11px] font-bold transition ${
                                  picked
                                    ? "border-pine bg-pine text-white"
                                    : "border-canvas-border bg-[#faf7f2] text-ink hover:border-pine"
                                }`}
                              >
                                {u.unitName}
                                {unitInCart ? ` (${unitInCart.qty})` : ""}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Harga & Info Grosir */}
                      <div className="mt-3">
                        <div className="flex items-baseline gap-2">
                          <span className="font-display text-lg font-extrabold tabular-nums text-pine">
                            {formatRupiah(liveResolved.unitPrice.toFixed(2))}
                          </span>
                          <span className="text-xs font-semibold text-ink-muted">
                            / {activeUnit.unitName}
                          </span>
                        </div>

                        {liveResolved.appliedTierLabel &&
                          liveResolved.unitPrice.lt(
                            new Decimal(activeUnit.sellPrice),
                          ) && (
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                              <span className="text-ink-muted line-through">
                                {formatRupiah(activeUnit.sellPrice)}
                              </span>
                              <span className="rounded bg-copper-tint px-1.5 py-0.5 font-extrabold text-copper-ink">
                                {liveResolved.appliedTierLabel}
                              </span>
                            </div>
                          )}

                        {nextTier && (
                          <div className="mt-1.5 rounded-lg border border-[#e6cbbd] bg-copper-tint px-2.5 py-1 text-[11px] font-bold text-copper-ink">
                            Beli &ge; {Number(nextTier.minQty)}{" "}
                            {activeUnit.unitName}:{" "}
                            <span className="tabular-nums">
                              {formatRupiah(nextTier.price)}
                            </span>
                          </div>
                        )}
                        {hasOtherUnitWholesale && (
                          <div className="mt-1.5 rounded-lg border border-canvas-border bg-[#faf7f2] px-2.5 py-1 text-[11px] font-semibold text-ink-muted">
                            Harga grosir tersedia di satuan lain
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Aksi Keranjang */}
                  <div className="border-t border-dashed border-[#dcd4c3] px-4 py-3">
                    <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-ink-muted">
                      <span>
                        Tersedia:{" "}
                        <strong className="tabular-nums text-ink">
                          {maxInUnit.toString()} {activeUnit.unitName}
                        </strong>
                      </span>
                      {Number(activeUnit.factorToBase) > 1 && (
                        <span className="font-mono text-[10px]">
                          1 {activeUnit.unitName} ={" "}
                          {Number(activeUnit.factorToBase)} {product.baseUnit}
                        </span>
                      )}
                    </div>

                    {cartQtyNum > 0 && canBuyUnit ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-pine bg-pine-tint p-1">
                        <button
                          type="button"
                          aria-label={`Kurangi ${product.name}`}
                          onClick={() => {
                            setWeighableDrafts((prev) => {
                              const next = { ...prev };
                              delete next[cartKey];
                              return next;
                            });
                            updateCartQty(
                              product,
                              activeUnit.id,
                              cartQtyNum - (product.isWeighable ? 0.5 : 1),
                            );
                          }}
                          className="flex h-11 w-11 items-center justify-center rounded-lg bg-white text-pine shadow-2xs transition hover:bg-canvas"
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </button>

                        <input
                          type="text"
                          inputMode={product.isWeighable ? "decimal" : "numeric"}
                          aria-label={`Jumlah ${product.name}`}
                          value={weighableDrafts[cartKey] ?? inCart?.qty ?? ""}
                          onChange={(e) => {
                            const val = product.isWeighable
                              ? e.target.value.replace(",", ".")
                              : e.target.value.replace(/\D/g, "");
                            const pattern = product.isWeighable
                              ? /^\d*(\.\d{0,3})?$/
                              : /^\d*$/;
                            if (val === "" || pattern.test(val)) {
                              setWeighableDrafts((prev) => ({
                                ...prev,
                                [cartKey]: val,
                              }));
                            }
                          }}
                          onBlur={() => {
                            const raw = weighableDrafts[cartKey];
                            setWeighableDrafts((prev) => {
                              const next = { ...prev };
                              delete next[cartKey];
                              return next;
                            });
                            if (raw === undefined) return;
                            const trimmed = raw.trim();
                            if (!trimmed) {
                              updateCartQty(product, activeUnit.id, 0);
                              return;
                            }
                            const parsed = Number(trimmed);
                            if (Number.isNaN(parsed) || parsed <= 0) {
                              updateCartQty(product, activeUnit.id, 0);
                              return;
                            }
                            const clamped = product.isWeighable
                              ? Math.min(maxInUnit.toNumber(), parsed)
                              : Math.min(maxInUnit.toNumber(), Math.floor(parsed));
                            updateCartQty(product, activeUnit.id, clamped);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              e.currentTarget.blur();
                            }
                          }}
                          className="min-h-11 w-16 rounded-lg bg-white text-center font-mono text-sm font-extrabold text-ink"
                        />

                        <button
                          type="button"
                          aria-label={`Tambah ${product.name}`}
                          disabled={cartQtyNum >= maxInUnit.toNumber()}
                          onClick={() => {
                            setWeighableDrafts((prev) => {
                              const next = { ...prev };
                              delete next[cartKey];
                              return next;
                            });
                            updateCartQty(
                              product,
                              activeUnit.id,
                              Math.min(
                                maxInUnit.toNumber(),
                                cartQtyNum + (product.isWeighable ? 0.5 : 1),
                              ),
                            );
                          }}
                          className="flex h-11 w-11 items-center justify-center rounded-lg bg-pine text-white transition hover:bg-pine-deep disabled:opacity-40"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ) : cartQtyNum > 0 ? (
                      <button
                        type="button"
                        onClick={() => updateCartQty(product, activeUnit.id, 0)}
                        className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-extrabold text-red-700 hover:bg-red-100"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                        <span>Hapus dari Keranjang (Stok Habis)</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canBuyUnit}
                        onClick={() =>
                          updateCartQty(
                            product,
                            activeUnit.id,
                            product.isWeighable
                              ? Math.min(1, maxInUnit.toNumber())
                              : 1,
                          )
                        }
                        className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover active:scale-[0.99] disabled:bg-surface-muted disabled:text-ink-muted"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {canBuyUnit ? "Tambah ke Keranjang" : "Stok Habis"}
                        </span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Bar Keranjang Mengambang Bawah (di atas bottom nav pada layar HP) */}
      {computedCart.totalItemsCount > 0 && (
        <div className="fixed inset-x-0 bottom-14.5 z-30 border-t border-canvas-border bg-[#faf7f2] px-3 py-2.5 shadow-[0_-4px_16px_rgba(22,27,24,0.12)] md:bottom-0 md:pb-[calc(0.625rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink-muted">
                <span>{computedCart.totalItemsCount} item di keranjang</span>
                {computedCart.wholesaleSavings.gt(0) && (
                  <span className="rounded bg-copper-tint px-1.5 py-0.5 text-[11px] font-extrabold text-copper-ink">
                    Hemat {formatRupiah(computedCart.wholesaleSavings.toFixed(0))}
                  </span>
                )}
              </div>
              <div className="font-display text-lg font-extrabold tabular-nums text-pine">
                {formatRupiah(computedCart.subtotal.toFixed(0))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setCheckoutError(null);
                setShowCheckout(true);
              }}
              className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl bg-copper px-5 text-sm font-extrabold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99]"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              <span>Lanjut Pesan</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Nav Pelanggan Mobile (selalu tersedia meskipun keranjang terisi) */}
      <nav
        aria-label="Navigasi aplikasi pelanggan"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-canvas-border bg-[#faf7f2] pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(22,27,24,0.08)] md:hidden"
      >
        <div className="grid grid-cols-4 gap-1 px-1.5 py-1">
          <Link
            href="/shop"
            className="flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl bg-copper px-1 text-[11px] font-bold text-white"
          >
            <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Belanja</span>
          </Link>
          <Link
            href="/shop/orders"
            className="relative flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold text-ink active:bg-surface-muted"
          >
            <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Pesanan</span>
            {consumer && consumer.activeOrdersCount > 0 && (
              <span className="absolute top-1.5 right-3 flex h-4 min-w-4 items-center justify-center rounded-full bg-pine px-1 font-mono text-[9px] font-extrabold text-white">
                {consumer.activeOrdersCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setShowTrackLookup(true)}
            className="flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold text-ink active:bg-surface-muted"
          >
            <Package className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Lacak</span>
          </button>
          <Link
            href={
              consumer
                ? "/shop/account"
                : `/shop/login?redirect=${encodeURIComponent(loginRedirectTarget)}`
            }
            className="flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold text-ink active:bg-surface-muted"
          >
            <User className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{consumer ? "Akun" : "Masuk"}</span>
          </Link>
        </div>
      </nav>

      {/* Modal Checkout Ringkas */}
      {showCheckout && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#161b18]/65 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCheckout(false);
          }}
        >
          <div className="ledger-enter flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-canvas-border bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-canvas-border bg-pine px-5 py-4 text-white">
              <div>
                <h2
                  id="checkout-modal-title"
                  className="font-display text-base font-extrabold text-white"
                >
                  Konfirmasi Pesanan ({activeStore.name})
                </h2>
                <p className="text-xs text-[#d8ede4]">
                  {storefront.tenant.name} · Harga grosir otomatis aktif
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup keranjang"
                onClick={() => setShowCheckout(false)}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/12 text-white hover:bg-white/20 focus-visible:outline-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleCheckoutSubmit}
              className="flex-1 space-y-5 overflow-y-auto p-5"
            >
              {checkoutError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-bold text-red-700"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{checkoutError}</span>
                </div>
              )}

              {/* Daftar Item Keranjang */}
              {computedCart.lines.length === 0 ? (
                <div className="rounded-xl border border-canvas-border bg-[#faf7f2] p-6 text-center text-xs font-semibold text-ink-muted">
                  Keranjang belanja masih kosong.
                </div>
              ) : (
                <div className="divide-y divide-dashed divide-[#dcd4c3] rounded-xl border border-canvas-border bg-[#faf7f2] px-4">
                  {computedCart.lines.map((line) => {
                    const lineQtyNum = Number(line.qty);
                    const lineFactor = safeDecimal(line.unit.factorToBase, "1");
                    const lineUsedBase = safeDecimal(line.qty).mul(lineFactor);
                    const usedOthersBase = Decimal.max(
                      0,
                      (usedBaseByProduct.get(line.product.id) ?? new Decimal(0)).minus(
                        lineUsedBase,
                      ),
                    );
                    const availBase = Decimal.max(
                      0,
                      safeDecimal(line.product.availableQtyBase),
                    );
                    const remBase = Decimal.max(
                      0,
                      availBase.minus(usedOthersBase),
                    );
                    const lineMax = line.product.isWeighable
                      ? remBase
                          .div(lineFactor)
                          .toDecimalPlaces(2, Decimal.ROUND_DOWN)
                      : remBase.div(lineFactor).floor();
                    const step = line.product.isWeighable ? 0.5 : 1;

                    return (
                      <div
                        key={line.key}
                        className="flex flex-wrap items-center justify-between gap-2.5 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold text-ink">
                            {line.product.name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                            <span>
                              {line.qty} {line.unit.unitName} ×{" "}
                              <strong className="text-pine">
                                {formatRupiah(line.unitPrice)}
                              </strong>
                            </span>
                            {line.appliedTierLabel && (
                              <span className="rounded bg-copper-tint px-1.5 py-0.5 font-extrabold text-copper-ink">
                                {line.appliedTierLabel}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <div className="flex items-center gap-1 rounded-lg border border-canvas-border bg-white p-0.5">
                            <button
                              type="button"
                              aria-label={`Kurangi ${line.product.name}`}
                              onClick={() =>
                                updateCartQty(
                                  line.product,
                                  line.unit.id,
                                  lineQtyNum - step,
                                )
                              }
                              className="flex h-11 w-11 items-center justify-center rounded-md text-pine hover:bg-pine-tint"
                            >
                              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <span className="min-w-8 text-center font-mono text-xs font-extrabold tabular-nums text-ink">
                              {line.qty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Tambah ${line.product.name}`}
                              disabled={lineQtyNum >= lineMax.toNumber()}
                              onClick={() =>
                                updateCartQty(
                                  line.product,
                                  line.unit.id,
                                  Math.min(lineMax.toNumber(), lineQtyNum + step),
                                )
                              }
                              className="flex h-11 w-11 items-center justify-center rounded-md text-pine hover:bg-pine-tint disabled:opacity-40"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                          <span className="min-w-20 text-right text-xs font-extrabold tabular-nums text-ink">
                            {formatRupiah(line.lineTotal)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Hapus ${line.product.name}`}
                            onClick={() =>
                              updateCartQty(line.product, line.unit.id, 0)
                            }
                            className="flex h-11 w-11 items-center justify-center rounded-lg text-ink-muted hover:bg-red-50 hover:text-red-700"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pilihan Layanan: Antar Kurir vs Ambil di Toko */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-ink">
                  1. Pilih Layanan Pengambilan
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {activeStore.onlineDeliveryEnabled && (
                    <button
                      type="button"
                      onClick={() => setFulfillmentType("DELIVERY")}
                      className={`flex min-h-14 items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                        fulfillmentType === "DELIVERY"
                          ? "border-pine bg-pine-tint"
                          : "border-canvas-border bg-white hover:border-pine/50"
                      }`}
                    >
                      <Truck
                        className="mt-0.5 h-4 w-4 shrink-0 text-pine"
                        aria-hidden="true"
                      />
                      <div>
                        <div className="text-xs font-extrabold text-ink">
                          Antar Kurir Toko
                        </div>
                        <div className="mt-0.5 text-[11px] text-ink-muted">
                          {Number(activeStore.deliveryFee) === 0
                            ? "Gratis ongkir"
                            : `Ongkir ${formatRupiah(activeStore.deliveryFee)}`}
                        </div>
                      </div>
                    </button>
                  )}

                  {activeStore.onlinePickupEnabled && (
                    <button
                      type="button"
                      onClick={() => setFulfillmentType("PICKUP")}
                      className={`flex min-h-14 items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                        fulfillmentType === "PICKUP"
                          ? "border-pine bg-pine-tint"
                          : "border-canvas-border bg-white hover:border-pine/50"
                      }`}
                    >
                      <ShoppingBag
                        className="mt-0.5 h-4 w-4 shrink-0 text-pine"
                        aria-hidden="true"
                      />
                      <div>
                        <div className="text-xs font-extrabold text-ink">
                          Ambil di Toko (Pickup)
                        </div>
                        <div className="mt-0.5 text-[11px] text-ink-muted">
                          Tanpa ongkir · Siap diambil di kasir
                        </div>
                      </div>
                    </button>
                  )}
                </div>

                {fulfillmentType === "DELIVERY" &&
                  computedCart.amountToFreeDelivery &&
                  computedCart.amountToFreeDelivery.gt(0) && (
                    <div className="rounded-xl border border-[#e6cbbd] bg-copper-tint px-3.5 py-2 text-xs font-bold text-copper-ink">
                      Tambah belanja{" "}
                      {formatRupiah(
                        computedCart.amountToFreeDelivery.toFixed(0),
                      )}{" "}
                      lagi untuk Gratis Ongkir!
                    </div>
                  )}

                {fulfillmentType === "DELIVERY" &&
                  computedCart.isFreeDeliveryApplied && (
                    <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-pine-tint px-3.5 py-2 text-xs font-bold text-pine">
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Gratis ongkir berlaku untuk pesanan ini.</span>
                    </div>
                  )}

                {deliveryBelowMin && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900">
                    Minimal belanja untuk Antar Kurir adalah{" "}
                    {formatRupiah(minOrderDec.toFixed(0))}.
                  </div>
                )}

                {/* Slot Waktu Pengiriman / Pengambilan */}
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold text-ink-muted">
                    Pilih Slot Waktu{" "}
                    {fulfillmentType === "DELIVERY"
                      ? "Pengiriman"
                      : "Pengambilan"}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {DELIVERY_SLOT_OPTIONS.map((slot) => {
                      const active = deliverySlotLabel === slot.label;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setDeliverySlotLabel(slot.label)}
                          aria-pressed={active}
                          className={`rounded-xl border px-3 py-2 text-left text-[11px] transition ${
                            active
                              ? "border-pine bg-pine-tint font-extrabold text-pine"
                              : "border-canvas-border bg-white font-semibold text-ink hover:border-pine/50"
                          }`}
                        >
                          <div>{slot.label}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Data Pemesan */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-ink">
                    2. Data Pemesan &amp; Pengiriman
                  </div>
                  {!consumer && (
                    <Link
                      href={`/shop/login?redirect=${encodeURIComponent(loginRedirectTarget)}`}
                      className="inline-flex min-h-11 items-center text-[11px] font-extrabold text-copper-ink underline"
                    >
                      Masuk Akun untuk Isi Alamat Otomatis
                    </Link>
                  )}
                </div>

                {/* Buku Alamat Tersimpan (khusus pembeli yang login & DELIVERY) */}
                {consumer &&
                  fulfillmentType === "DELIVERY" &&
                  consumer.addresses.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-canvas-border bg-[#faf7f2] p-3">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-pine">
                        <span>Pilih dari Buku Alamat Tersimpan</span>
                        <Link
                          href="/shop/account"
                          className="inline-flex min-h-11 items-center text-copper-ink underline"
                        >
                          Kelola Alamat
                        </Link>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {consumer.addresses.map((addr) => {
                          const picked = selectedAddressId === addr.id;
                          return (
                            <button
                              key={addr.id}
                              type="button"
                              onClick={() => applySavedAddress(addr)}
                              className={`rounded-xl border p-2.5 text-left text-xs transition ${
                                picked
                                  ? "border-pine bg-pine-tint"
                                  : "border-canvas-border bg-white hover:border-pine/50"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 font-extrabold text-ink">
                                <span>{addr.label}</span>
                                {addr.isDefault && (
                                  <span className="rounded bg-pine px-1.5 py-0.5 text-[9px] text-white">
                                    Utama
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 line-clamp-2 text-[11px] text-ink-muted">
                                {addr.fullAddress}
                              </div>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAddressId("MANUAL");
                            setDeliveryAddress("");
                            setDeliveryLatitude("");
                            setDeliveryLongitude("");
                            setDeliveryNotes("");
                          }}
                          className={`rounded-xl border p-2.5 text-left text-xs transition ${
                            selectedAddressId === "MANUAL"
                              ? "border-copper bg-copper-tint text-copper-ink"
                              : "border-dashed border-canvas-border bg-white text-ink"
                          }`}
                        >
                          <div className="font-extrabold">
                            + Alamat Baru / Ketik Manual
                          </div>
                          <div className="mt-0.5 text-[11px] text-ink-muted">
                            Kirim ke alamat lain kali ini
                          </div>
                        </button>
                      </div>
                    </div>
                  )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="o2o-cust-name"
                      className="mb-1 block text-xs font-bold text-ink-muted"
                    >
                      Nama Lengkap / Warung *
                    </label>
                    <input
                      id="o2o-cust-name"
                      type="text"
                      required
                      minLength={2}
                      value={customerName}
                      onChange={(e) => {
                        hasEditedCustomerRef.current = true;
                        setCustomerName(e.target.value);
                      }}
                      placeholder="Contoh: Ibu Siti / Warung Barokah"
                      className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3.5 text-sm text-ink focus:border-pine"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="o2o-cust-phone"
                      className="mb-1 block text-xs font-bold text-ink-muted"
                    >
                      Nomor WhatsApp Aktif *
                    </label>
                    <input
                      id="o2o-cust-phone"
                      type="tel"
                      required
                      minLength={8}
                      value={customerPhone}
                      onChange={(e) => {
                        hasEditedCustomerRef.current = true;
                        setCustomerPhone(e.target.value);
                      }}
                      placeholder="0812xxxxxxxx"
                      className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3.5 text-sm text-ink focus:border-pine"
                    />
                  </div>
                </div>

                {fulfillmentType === "DELIVERY" && (
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="o2o-cust-addr"
                        className="mb-1 block text-xs font-bold text-ink-muted"
                      >
                        Alamat Lengkap Pengiriman *
                      </label>
                      <textarea
                        id="o2o-cust-addr"
                        rows={2}
                        required
                        minLength={6}
                        value={deliveryAddress}
                        onChange={(e) => {
                          hasEditedCustomerRef.current = true;
                          setDeliveryAddress(e.target.value);
                          if (selectedAddressId !== "MANUAL") {
                            setSelectedAddressId("MANUAL");
                          }
                        }}
                        placeholder="Jalan, nomor rumah/warung, RT/RW, dan patokan terdekat"
                        className="w-full rounded-xl border border-canvas-border bg-white px-3.5 py-2.5 text-sm text-ink focus:border-pine"
                      />
                    </div>

                    <LocationPinPicker
                      latitude={deliveryLatitude}
                      longitude={deliveryLongitude}
                      onChange={({ latitude, longitude }) => {
                        hasEditedCustomerRef.current = true;
                        setDeliveryLatitude(latitude);
                        setDeliveryLongitude(longitude);
                      }}
                      label="Pin Lokasi GPS Antar (Opsional)"
                      helperText={
                        Number(activeStore.deliveryFeePerKm) > 0
                          ? `Tarif cabang ini: Ongkir dasar ${formatRupiah(activeStore.deliveryFee)} + ${formatRupiah(activeStore.deliveryFeePerKm)}/km${activeStore.maxDeliveryRadiusKm ? ` (maks. ${Number(activeStore.maxDeliveryRadiusKm)} km)` : ""}.`
                          : "Sertakan titik GPS agar kurir menemukan lokasi Anda dengan cepat."
                      }
                      compact
                    />

                    {computedCart.distanceKm !== null && (
                      <div
                        className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                          computedCart.outOfRange
                            ? "border-red-200 bg-red-50 text-red-700"
                            : "border-emerald-200 bg-emerald-50 text-emerald-800"
                        }`}
                      >
                        {computedCart.outOfRange ? (
                          <span>
                            Lokasi Anda ({formatDistanceKm(computedCart.distanceKm)}) di luar jangkauan antar cabang ini (maks. {computedCart.maxDeliveryRadiusKm} km). Pilih cabang lain atau gunakan Ambil di Toko.
                          </span>
                        ) : (
                          <span>
                            Jarak dari cabang {activeStore.name}:{" "}
                            {formatDistanceKm(computedCart.distanceKm)}
                            {computedCart.isDistanceBased && !computedCart.isFreeDeliveryApplied
                              ? ` (Ongkir terhitung: ${formatRupiah(computedCart.deliveryFee.toFixed(0))})`
                              : ""}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="o2o-cust-notes"
                    className="mb-1 block text-xs font-bold text-ink-muted"
                  >
                    Catatan Tambahan (Opsional)
                  </label>
                  <input
                    id="o2o-cust-notes"
                    type="text"
                    value={deliveryNotes}
                    onChange={(e) => {
                      hasEditedCustomerRef.current = true;
                      setDeliveryNotes(e.target.value);
                    }}
                    placeholder="Contoh: Bawa kembalian Rp 100.000 / antar sore"
                    className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3.5 text-sm text-ink focus:border-pine"
                  />
                </div>

                {consumer &&
                  fulfillmentType === "DELIVERY" &&
                  selectedAddressId === "MANUAL" && (
                    <div className="space-y-2 rounded-xl border border-canvas-border bg-[#faf7f2] p-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
                        <input
                          type="checkbox"
                          checked={saveAddressToBook}
                          onChange={(e) =>
                            setSaveAddressToBook(e.target.checked)
                          }
                          className="h-4 w-4 rounded border-canvas-border accent-pine"
                        />
                        <span>Simpan alamat ini ke Buku Alamat saya</span>
                      </label>
                      {saveAddressToBook && (
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={50}
                          aria-label="Label alamat tersimpan"
                          value={newAddressLabel}
                          onChange={(e) => setNewAddressLabel(e.target.value)}
                          placeholder="Label alamat (misal: Rumah / Warung)"
                          className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3 text-xs font-bold text-ink focus:border-pine"
                        />
                      )}
                    </div>
                  )}
              </div>

              {/* Metode Pembayaran */}
              <div className="space-y-2.5">
                <div className="text-xs font-extrabold text-ink">
                  3. Metode Pembayaran
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      {
                        value: "CASH",
                        label:
                          fulfillmentType === "DELIVERY"
                            ? "COD (Tunai)"
                            : "Bayar di Toko",
                      },
                      { value: "QRIS", label: "QRIS Toko" },
                      { value: "TRANSFER", label: "Transfer" },
                    ] as const
                  ).map((pm) => (
                    <button
                      key={pm.value}
                      type="button"
                      onClick={() => setPaymentMethod(pm.value)}
                      className={`min-h-11 rounded-xl border px-2 py-2 text-xs font-extrabold transition ${
                        paymentMethod === pm.value
                          ? "border-pine bg-pine text-white"
                          : "border-canvas-border bg-white text-ink hover:border-pine"
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>

                {paymentMethod === "TRANSFER" && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-ink-muted">
                      Pilih Bank Virtual Account (Verifikasi Otomatis)
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: "VA_BCA", label: "BCA" },
                          { id: "VA_BRI", label: "BRI" },
                          { id: "VA_BNI", label: "BNI" },
                          { id: "VA_MANDIRI", label: "Mandiri" },
                        ] as const
                      ).map((bank) => (
                        <button
                          key={bank.id}
                          type="button"
                          aria-pressed={vaBankChannel === bank.id}
                          onClick={() => setVaBankChannel(bank.id)}
                          className={`min-h-10 rounded-xl border text-xs font-extrabold transition ${
                            vaBankChannel === bank.id
                              ? "border-pine bg-pine-tint text-pine"
                              : "border-canvas-border bg-white text-ink hover:border-pine/50"
                          }`}
                        >
                          {bank.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {paymentMethod !== "CASH" && (
                  <div className="rounded-xl border border-canvas-border bg-[#faf7f2] p-3 text-xs text-ink">
                    <div className="font-extrabold text-pine">
                      Instruksi Pembayaran Toko:
                    </div>
                    <p className="mt-1 whitespace-pre-line text-ink-muted">
                      {activeStore.onlinePaymentNotes ||
                        "Nomor rekening atau kode QRIS akan diberikan oleh admin toko melalui WhatsApp setelah pesanan dikirim."}
                    </p>
                  </div>
                )}
              </div>

              {/* Voucher Promo & Poin Member */}
              <div className="space-y-2.5 rounded-2xl border border-canvas-border bg-[#faf7f2] p-3.5">
                <div className="text-xs font-extrabold text-ink">
                  4. Voucher Promo &amp; Poin Member
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Kode voucher promo"
                    value={voucherInput}
                    onChange={(e) =>
                      setVoucherInput(e.target.value.toUpperCase())
                    }
                    placeholder="Masukkan kode voucher"
                    className="min-h-10 flex-1 rounded-xl border border-canvas-border bg-white px-3 font-mono text-xs font-bold uppercase text-ink"
                  />
                  <button
                    type="button"
                    disabled={voucherLoading || !voucherInput.trim()}
                    onClick={() => void handleValidateVoucher(voucherInput)}
                    className="min-h-10 rounded-xl bg-pine px-4 text-xs font-bold text-white hover:bg-pine-deep disabled:opacity-50"
                  >
                    {voucherLoading ? "Cek..." : "Pakai"}
                  </button>
                </div>
                {voucherFeedback && (
                  <p
                    className={`text-[11px] font-bold ${
                      appliedVoucher?.valid
                        ? "text-emerald-800"
                        : "text-red-700"
                    }`}
                  >
                    {voucherFeedback}
                  </p>
                )}

                {consumer &&
                  tenantLoyalty &&
                  tenantLoyalty.loyaltyEnabled &&
                  tenantLoyalty.pointsBalance > 0 && (
                    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white p-2.5 text-xs">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={useLoyaltyPoints}
                          onChange={(e) =>
                            setUseLoyaltyPoints(e.target.checked)
                          }
                          className="h-4 w-4 rounded accent-emerald-700"
                        />
                        <div>
                          <div className="flex items-center gap-1 font-extrabold text-pine">
                            <Award className="h-3.5 w-3.5" />
                            <span>
                              Tukar {tenantLoyalty.pointsBalance.toLocaleString("id-ID")} Poin Member
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600">
                            Hemat hingga{" "}
                            {formatRupiah(tenantLoyalty.estimatedValueRupiah)}
                          </div>
                        </div>
                      </div>
                      {loyaltyPreview.discountAmount.gt(0) && (
                        <span className="font-mono text-xs font-extrabold text-emerald-800">
                          -{formatRupiah(loyaltyPreview.discountAmount.toFixed(0))}
                        </span>
                      )}
                    </label>
                  )}
              </div>

              {/* Ringkasan Total Deep Pine */}
              <div className="rounded-2xl bg-pine p-4 text-white">
                <div className="space-y-1.5 text-xs text-[#d8ede4]">
                  <div className="flex justify-between">
                    <span>Subtotal Belanja</span>
                    <strong className="tabular-nums text-white">
                      {formatRupiah(computedCart.subtotal.toFixed(0))}
                    </strong>
                  </div>
                  {computedCart.wholesaleSavings.gt(0) && (
                    <div className="flex justify-between">
                      <span>Hemat Harga Grosir</span>
                      <strong className="tabular-nums text-[#f3b699]">
                        -{formatRupiah(computedCart.wholesaleSavings.toFixed(0))}
                      </strong>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>
                      Ongkos Kirim
                      {computedCart.distanceKm !== null
                        ? ` (${formatDistanceKm(computedCart.distanceKm)})`
                        : ""}
                    </span>
                    <strong className="tabular-nums text-white">
                      {computedCart.deliveryFee.eq(0)
                        ? "Gratis"
                        : formatRupiah(computedCart.deliveryFee.toFixed(0))}
                    </strong>
                  </div>
                  {voucherDiscountDec.gt(0) && (
                    <div className="flex justify-between">
                      <span>
                        Voucher ({appliedVoucher?.voucher?.code ?? ""})
                      </span>
                      <strong className="tabular-nums text-[#f3b699]">
                        -{formatRupiah(voucherDiscountDec.toFixed(0))}
                      </strong>
                    </div>
                  )}
                  {loyaltyPreview.discountAmount.gt(0) && (
                    <div className="flex justify-between">
                      <span>
                        Tukar {loyaltyPreview.pointsUsed.toLocaleString("id-ID")} Poin
                      </span>
                      <strong className="tabular-nums text-[#f3b699]">
                        -{formatRupiah(loyaltyPreview.discountAmount.toFixed(0))}
                      </strong>
                    </div>
                  )}
                </div>
                <div className="mt-3 flex items-baseline justify-between border-t border-dashed border-white/20 pt-3">
                  <span className="text-xs font-bold text-[#d8ede4]">
                    Total Pembayaran
                  </span>
                  <span className="font-display text-2xl font-extrabold tabular-nums text-white">
                    {formatRupiah(finalPayableTotal.toFixed(0))}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={
                  submittingOrder ||
                  computedCart.lines.length === 0 ||
                  deliveryBelowMin ||
                  computedCart.outOfRange
                }
                className="min-h-12 w-full rounded-xl bg-copper px-5 text-sm font-extrabold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99] disabled:bg-surface-muted disabled:text-ink-muted"
              >
                {submittingOrder
                  ? "Mengirim Pesanan ke Toko..."
                  : "Kirim Pesanan Sekarang"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cari Kode Lacak Pesanan */}
      {showTrackLookup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="track-lookup-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161b18]/65 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTrackLookup(false);
          }}
        >
          <div className="ledger-enter w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="track-lookup-title"
                className="font-display text-base font-extrabold text-ink"
              >
                Lacak Status Pesanan
              </h2>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setShowTrackLookup(false)}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Masukkan nomor pesanan Anda (contoh: ORD-PST-261201-7K3M).
            </p>
            <form onSubmit={handleTrackLookupSubmit} className="mt-4 space-y-3">
              <input
                type="text"
                required
                aria-label="Kode pesanan"
                value={trackCodeInput}
                onChange={(e) =>
                  setTrackCodeInput(e.target.value.toUpperCase())
                }
                placeholder="ORD-..."
                className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2] px-3.5 font-mono text-sm font-bold text-ink focus:border-pine focus:bg-white"
              />
              <button
                type="submit"
                className="min-h-11 w-full rounded-xl bg-pine px-4 text-xs font-extrabold text-white transition hover:bg-pine-deep"
              >
                Cek Status Pesanan
              </button>
            </form>
          </div>
        </div>
      )}

      {showStoreChat && (
        <StoreChatDrawer
          storeId={activeStore.id}
          tenantName={storefront.tenant.name}
          storeName={activeStore.name}
          consumer={consumer}
          loginRedirectUrl={loginRedirectTarget}
          whatsappHref={
            storeWaNormalized
              ? `https://wa.me/${storeWaNormalized}?text=${encodeURIComponent(`Halo ${storefront.tenant.name} (${activeStore.name}), saya ingin bertanya tentang produk di etalase online.`)}`
              : null
          }
          onClose={() => setShowStoreChat(false)}
        />
      )}
    </div>
  );
}

export default function PublicStorefrontPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-grosir-canvas px-4 py-12">
          <div className="mx-auto max-w-6xl space-y-5">
            <div className="skeleton-bar h-36 w-full rounded-2xl" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="skeleton-bar h-64 rounded-2xl" />
              ))}
            </div>
          </div>
        </div>
      }
    >
      <PublicStorefrontContent />
    </Suspense>
  );
}
