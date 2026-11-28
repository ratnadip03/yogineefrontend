import { create } from 'zustand';
import { getCartService } from '../services';
import type { Cart, CartItem, CartPriceChangeNotice, Paise } from '../types';

interface OptimisticPriceMeta {
  pricePaise?: Paise;
  mrpPaise?: Paise;
}

interface CartState {
  items: CartItem[];
  couponCode?: string;
  couponDiscountPaise: Paise;
  subtotalPaise: Paise;
  shippingPaise: Paise;
  totalPaise: Paise;
  priceChanges?: CartPriceChangeNotice[];
  itemCount: number;
  isLoading: boolean;
  isSyncing: boolean;
  lastSyncedAt: number;

  loadCart: () => Promise<void>;
  addItem: (
    productId: string,
    variantId?: string,
    quantity?: number,
    meta?: OptimisticPriceMeta,
  ) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  applyCoupon: (code: string) => Promise<void>;
  removeCoupon: () => Promise<void>;
  clearCart: () => Promise<void>;
  revalidateCart: () => Promise<Cart>;
}

function mapCart(cart: Cart) {
  return {
    items: cart.items,
    couponCode: cart.couponCode,
    couponDiscountPaise: cart.couponDiscountPaise,
    subtotalPaise: cart.subtotalPaise,
    shippingPaise: cart.shippingPaise,
    totalPaise: cart.totalPaise,
    priceChanges: cart.priceChanges,
    itemCount: cart.items.reduce((sum, i) => sum + i.quantity, 0),
    lastSyncedAt: Date.now(),
  };
}

function captureSnapshot(state: CartState) {
  return {
    items: state.items,
    couponCode: state.couponCode,
    couponDiscountPaise: state.couponDiscountPaise,
    subtotalPaise: state.subtotalPaise,
    shippingPaise: state.shippingPaise,
    totalPaise: state.totalPaise,
    priceChanges: state.priceChanges,
    itemCount: state.itemCount,
    lastSyncedAt: state.lastSyncedAt,
  };
}

function computeOptimisticTotals(items: CartItem[], couponDiscountPaise: Paise, prevShipping: Paise) {
  const subtotalPaise = items.reduce((sum, i) => sum + i.pricePaise * i.quantity, 0);
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const shippingPaise = subtotalPaise === 0 ? 0 : prevShipping;
  const totalPaise = Math.max(0, subtotalPaise - couponDiscountPaise + shippingPaise);
  return { itemCount, subtotalPaise, shippingPaise, totalPaise };
}

const inFlightAddKeys = new Set<string>();
const inFlightUpdateIds = new Set<string>();
let cartRequestSeq = 0;

export const useCartStore = create<CartState>((set, get) => ({
  items: [],
  couponCode: undefined,
  couponDiscountPaise: 0,
  subtotalPaise: 0,
  shippingPaise: 0,
  totalPaise: 0,
  priceChanges: undefined,
  itemCount: 0,
  isLoading: false,
  isSyncing: false,
  lastSyncedAt: 0,

  loadCart: async () => {
    const seq = ++cartRequestSeq;
    set({ isLoading: true });
    try {
      const cart = await getCartService().getCart();
      if (seq !== cartRequestSeq) {
        set({ isLoading: false });
        return;
      }
      set({ ...mapCart(cart), isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },

  addItem: async (productId, variantId, quantity = 1, meta) => {
    const dedupeKey = `${productId}:${variantId ?? 'default'}`;
    if (inFlightAddKeys.has(dedupeKey)) {
      return;
    }
    inFlightAddKeys.add(dedupeKey);
    const seq = ++cartRequestSeq;

    const prev = captureSnapshot(get());
    const existingIdx = prev.items.findIndex(
      (i) => i.productId === productId && (i.variantId ?? undefined) === (variantId ?? undefined),
    );

    const nextItems = [...prev.items];
    if (existingIdx >= 0) {
      const cur = nextItems[existingIdx];
      nextItems[existingIdx] = {
        ...cur,
        quantity: Math.min(50, cur.quantity + quantity),
      };
    } else {
      const pricePaise = meta?.pricePaise ?? 0;
      const mrpPaise = meta?.mrpPaise ?? pricePaise;
      nextItems.push({
        id: `optimistic-${productId}-${variantId ?? '0'}-${Date.now()}`,
        productId,
        variantId,
        quantity,
        pricePaise,
        mrpPaise,
      });
    }

    const totals = computeOptimisticTotals(nextItems, prev.couponDiscountPaise, prev.shippingPaise);
    set({ items: nextItems, ...totals, isSyncing: true });

    try {
      const cart = await getCartService().addItem(productId, variantId, quantity);
      if (seq === cartRequestSeq) {
        set({ ...mapCart(cart), isSyncing: false });
      } else {
        set({ isSyncing: false });
      }
    } catch (err) {
      set({ ...prev, isSyncing: false });
      throw err;
    } finally {
      inFlightAddKeys.delete(dedupeKey);
    }
  },

  updateQuantity: async (itemId, quantity) => {
    if (inFlightUpdateIds.has(itemId)) {
      return;
    }
    inFlightUpdateIds.add(itemId);
    const seq = ++cartRequestSeq;

    const prev = captureSnapshot(get());
    const nextItems =
      quantity <= 0
        ? prev.items.filter((i) => i.id !== itemId)
        : prev.items.map((i) => (i.id === itemId ? { ...i, quantity: Math.min(50, quantity) } : i));

    const totals = computeOptimisticTotals(nextItems, prev.couponDiscountPaise, prev.shippingPaise);
    set({ items: nextItems, ...totals, isSyncing: true });

    try {
      const cart = await getCartService().updateQuantity(itemId, quantity);
      if (seq === cartRequestSeq) {
        set({ ...mapCart(cart), isSyncing: false });
      } else {
        set({ isSyncing: false });
      }
    } catch (err) {
      set({ ...prev, isSyncing: false });
      throw err;
    } finally {
      inFlightUpdateIds.delete(itemId);
    }
  },

  removeItem: async (itemId) => {
    if (inFlightUpdateIds.has(itemId)) {
      return;
    }
    inFlightUpdateIds.add(itemId);
    const seq = ++cartRequestSeq;

    const prev = captureSnapshot(get());
    const nextItems = prev.items.filter((i) => i.id !== itemId);
    const totals = computeOptimisticTotals(nextItems, prev.couponDiscountPaise, prev.shippingPaise);
    set({ items: nextItems, ...totals, isSyncing: true });

    try {
      const cart = await getCartService().removeItem(itemId);
      if (seq === cartRequestSeq) {
        set({ ...mapCart(cart), isSyncing: false });
      } else {
        set({ isSyncing: false });
      }
    } catch (err) {
      set({ ...prev, isSyncing: false });
      throw err;
    } finally {
      inFlightUpdateIds.delete(itemId);
    }
  },

  applyCoupon: async (code) => {
    const seq = ++cartRequestSeq;
    set({ isSyncing: true });
    try {
      const cart = await getCartService().applyCoupon(code);
      if (seq === cartRequestSeq) {
        set({ ...mapCart(cart), isSyncing: false });
      } else {
        set({ isSyncing: false });
      }
    } catch (err) {
      set({ isSyncing: false });
      throw err;
    }
  },

  removeCoupon: async () => {
    const seq = ++cartRequestSeq;
    set({ isSyncing: true });
    try {
      const cart = await getCartService().removeCoupon();
      if (seq === cartRequestSeq) {
        set({ ...mapCart(cart), isSyncing: false });
      } else {
        set({ isSyncing: false });
      }
    } catch {
      set({ isSyncing: false });
    }
  },

  clearCart: async () => {
    const seq = ++cartRequestSeq;
    const cart = await getCartService().clearCart();
    if (seq === cartRequestSeq) {
      set({ ...mapCart(cart) });
    }
  },

  revalidateCart: async () => {
    const seq = ++cartRequestSeq;
    const cart = await getCartService().revalidateCart();
    if (seq === cartRequestSeq) {
      set({ ...mapCart(cart) });
    }
    return cart;
  },
}));
