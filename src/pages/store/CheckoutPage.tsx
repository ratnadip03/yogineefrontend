import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, CheckCircle2, CreditCard, ShieldCheck, Tag, Truck, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, EmptyState, Input, Select } from '../../components/ui';
import { env } from '../../config';
import { useProducts, useSettings } from '../../hooks';
import { getOrderService, getPaymentService } from '../../services';
import { useAuthStore, useCartStore } from '../../stores';
import type { Order, PaymentMethod } from '../../types';
import { formatPrice } from '../../utils';

const INDIAN_STATES = [
  'Andhra Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
].map((s) => ({ value: s, label: s }));

const addressSchema = z.object({
  name: z.string().min(2, 'Full name is required'),
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  email: z.string().email('Valid email required').optional().or(z.literal('')),
  houseNumber: z.string().min(1, 'House / Flat number is required'),
  street: z.string().min(2, 'Street / Road is required'),
  area: z.string().min(2, 'Area / Locality is required'),
  city: z.string().min(2, 'City is required'),
  state: z.string().min(2, 'State is required'),
  pinCode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code'),
});

type AddressFormValues = z.infer<typeof addressSchema>;

export const CheckoutPage: React.FC = () => {
  const navigate = useNavigate();
  const { customer } = useAuthStore();
  const {
    items,
    couponCode,
    couponDiscountPaise,
    subtotalPaise,
    shippingPaise,
    totalPaise,
    priceChanges,
    revalidateCart,
    loadCart,
    applyCoupon,
    removeCoupon,
  } = useCartStore();
  const { data: settings } = useSettings();
  const { data: productsRes } = useProducts({ perPage: 100 });
  const productMap = new Map(productsRes?.data.map((p) => [p.id, p]) ?? []);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [submitting, setSubmitting] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);

  const defaultAddr = customer?.addresses?.find((a) => a.isDefault) ?? customer?.addresses?.[0];

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AddressFormValues>({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      name: defaultAddr?.name ?? customer?.name ?? '',
      phone: defaultAddr?.phone ?? customer?.phone ?? '',
      email: defaultAddr?.email ?? customer?.email ?? '',
      houseNumber: defaultAddr?.houseNumber ?? '',
      street: defaultAddr?.street ?? '',
      area: defaultAddr?.area ?? '',
      city: defaultAddr?.city ?? '',
      state: defaultAddr?.state ?? 'Maharashtra',
      pinCode: defaultAddr?.pinCode ?? '',
    },
  });

  useEffect(() => {
    void revalidateCart();
  }, [revalidateCart]);

  const codFee = paymentMethod === 'cod' ? (settings?.codChargePaise ?? 0) : 0;
  const finalTotal = totalPaise + codFee;

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code || applyingCoupon) return;
    setApplyingCoupon(true);
    try {
      await applyCoupon(code);
      toast.success(`Coupon ${code} applied`);
      setCouponInput('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid or ineligible coupon code');
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = async () => {
    if (applyingCoupon) return;
    setApplyingCoupon(true);
    try {
      await removeCoupon();
      toast.success('Coupon removed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove coupon');
    } finally {
      setApplyingCoupon(false);
    }
  };

  const onSubmit = async (address: AddressFormValues) => {
    setSubmitting(true);
    try {
      const orderService = getOrderService();
      const validation = await orderService.validateCheckout(couponCode);
      if (!validation.valid) {
        toast.error(validation.errors[0] ?? 'Please review your cart before checkout.');
        await loadCart();
        setSubmitting(false);
        return;
      }
      if (validation.priceChanged) {
        toast('Product prices were updated to the latest store rates. Please review and confirm.', {
          icon: 'ℹ️',
        });
        await loadCart();
        setSubmitting(false);
        return;
      }

      const order = await orderService.createOrder({
        items: validation.cart.items,
        shippingAddress: address,
        paymentMethod,
        couponCode: validation.cart.couponCode,
      });

      if (paymentMethod === 'razorpay') {
        const paymentService = getPaymentService();
        const rzpOrder = await paymentService.createRazorpayOrder(order.id);
        await paymentService.verifyPayment({
          orderId: order.id,
          razorpay_order_id: rzpOrder.razorpayOrderId,
          razorpay_payment_id: `pay_demo_${Date.now()}`,
          razorpay_signature: 'demo_signature_placeholder',
        });
      }

      await loadCart();
      setPlacedOrder(order);
      toast.success(`Demo order ${order.orderNumber} placed!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (placedOrder) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="rounded-2xl border border-border bg-white p-6 sm:p-8 text-center space-y-5 shadow-sm">
          <div className="h-16 w-16 rounded-full bg-emerald-50 text-success mx-auto flex items-center justify-center">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <div className="inline-block px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
            DEMONSTRATION ORDER — NO REAL PAYMENT CHARGED
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-text-primary">
            Order Placed Successfully
          </h1>
          <p className="text-sm text-text-secondary">
            Order Number: <strong className="text-text-primary">{placedOrder.orderNumber}</strong>
            <br />
            Payable Total: <strong className="text-primary">{formatPrice(placedOrder.totalPaise)}</strong>{' '}
            ({placedOrder.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Simulated Razorpay'})
          </p>

          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Button onClick={() => navigate(`/account/orders/${placedOrder.id}`)}>
              Track Order Progress
            </Button>
            <Button variant="outline" onClick={() => navigate('/products')}>
              Continue Shopping
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16">
        <EmptyState
          title="Your cart is empty"
          description="Add products to your cart before proceeding to checkout."
          actionLabel="Browse Products"
          onAction={() => navigate('/products')}
        />
      </div>
    );
  }

  if (env.dataMode === 'api' && !customer) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-text-primary">Sign in to complete your order</h1>
        <p className="text-sm text-text-secondary">
          Please sign in to your customer account so your order history and tracking stay saved securely.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Button onClick={() => navigate('/login', { state: { from: '/checkout' } })}>
            Sign In / Google
          </Button>
          <Button variant="outline" onClick={() => navigate('/signup')}>
            Create Account
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <div className="mb-3">
        <Link to="/" className="text-link">
          Home
        </Link>{' '}
        / <Link to="/cart" className="text-link">Bag</Link> / <span>Checkout</span>
      </div>
      <h1 className="text-2xl sm:text-3xl font-bold text-text-primary mb-2">Checkout</h1>
      <p className="text-sm text-text-secondary mb-6">
        Totals are validated securely from the store catalog before order creation.
      </p>

      {customer && !customer.phone && (
        <div className="mb-6 rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-3">
          <span>
            Your account does not have a mobile number saved yet. Complete your profile or enter your
            10-digit mobile number below before placing the order.
          </span>
          <Link
            to="/account?complete_profile=1&next=/checkout"
            className="text-link font-medium shrink-0"
          >
            Complete profile
          </Link>
        </div>
      )}

      {priceChanges && priceChanges.length > 0 && (
        <div className="mb-6 rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900 flex gap-3">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Some product prices changed since you added them:</p>
            <ul className="list-disc pl-5 mt-1 text-xs">
              {priceChanges.map((p) => (
                <li key={p.itemId}>
                  {p.productName}: {formatPrice(p.oldPricePaise)} &rarr;{' '}
                  <strong>{formatPrice(p.newPricePaise)}</strong>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Shipping & Payment */}
        <div className="lg:col-span-7 space-y-6">
          {customer && customer.addresses.length > 0 && (
            <div className="bg-white border border-border rounded-xl p-5">
              <h2 className="text-base font-bold text-text-primary mb-3 font-sans">
                Saved Addresses
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {customer.addresses.map((addr, idx) => (
                  <button
                    key={addr.id ?? idx}
                    type="button"
                    onClick={() =>
                      reset({
                        name: addr.name,
                        phone: addr.phone,
                        email: addr.email ?? customer.email,
                        houseNumber: addr.houseNumber,
                        street: addr.street,
                        area: addr.area,
                        city: addr.city,
                        state: addr.state,
                        pinCode: addr.pinCode,
                      })
                    }
                    className="text-left p-3 rounded-lg border border-border hover:border-primary hover:bg-cream/40 transition-colors text-xs space-y-0.5 cursor-pointer"
                  >
                    <p className="font-semibold text-sm text-text-primary">{addr.name}</p>
                    <p className="text-text-secondary">
                      {addr.houseNumber}, {addr.street}, {addr.area}
                    </p>
                    <p className="text-text-secondary">
                      {addr.city}, {addr.state} - {addr.pinCode}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-border rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-bold text-text-primary font-sans">Delivery Address</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Full Name *" {...register('name')} error={errors.name?.message} />
              <Input
                label="Mobile Number *"
                placeholder="10-digit number"
                {...register('phone')}
                error={errors.phone?.message}
              />
            </div>
            <Input
              label="Account Email (optional)"
              type="email"
              {...register('email')}
              error={errors.email?.message}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="House / Flat No. *"
                {...register('houseNumber')}
                error={errors.houseNumber?.message}
              />
              <Input label="Street / Road *" {...register('street')} error={errors.street?.message} />
            </div>
            <Input label="Area / Locality *" {...register('area')} error={errors.area?.message} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input label="City *" {...register('city')} error={errors.city?.message} />
              <Select
                label="State *"
                options={INDIAN_STATES}
                {...register('state')}
                error={errors.state?.message}
              />
              <Input
                label="PIN Code *"
                maxLength={6}
                {...register('pinCode')}
                error={errors.pinCode?.message}
              />
            </div>
          </div>

          <div className="bg-white border border-border rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-bold text-text-primary font-sans">Payment Option</h2>
            <div className="space-y-3">
              {settings?.codAvailable !== false && (
                <label
                  className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                    paymentMethod === 'cod'
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-primary/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === 'cod'}
                    onChange={() => setPaymentMethod('cod')}
                    className="mt-1 accent-primary"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm flex items-center gap-2">
                        <Truck className="h-4 w-4 text-primary" /> Cash on Delivery (COD)
                      </span>
                      {(settings?.codChargePaise ?? 0) > 0 && (
                        <span className="text-xs font-medium text-text-secondary">
                          +{formatPrice(settings!.codChargePaise)} fee
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-text-secondary mt-1">
                      Pay in cash when your order arrives at your doorstep.
                    </p>
                  </div>
                </label>
              )}

              <label
                className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                  paymentMethod === 'razorpay'
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/40'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === 'razorpay'}
                  onChange={() => setPaymentMethod('razorpay')}
                  className="mt-1 accent-primary"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-primary" /> Online Payment (Razorpay)
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                      Demo Simulation
                    </span>
                  </div>
                  <p className="text-xs text-text-secondary mt-1">
                    Razorpay is not connected yet. In production, Laravel verifies prices from
                    MySQL and creates a signed Razorpay order for {formatPrice(totalPaise)}.
                  </p>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Right: Order Summary */}
        <div className="lg:col-span-5">
          <div className="bg-cream/60 border border-border rounded-xl p-5 sm:p-6 space-y-4 sticky top-24">
            <h2 className="text-lg font-bold text-text-primary font-sans">Order Summary</h2>
            <div className="divide-y divide-border max-h-64 overflow-y-auto pr-1">
              {items.map((item) => {
                const prod = productMap.get(item.productId);
                const variant = item.variantId
                  ? prod?.variants.find((v) => v.id === item.variantId)
                  : undefined;
                return (
                  <div key={item.id} className="py-2.5 flex justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-text-primary truncate">
                        {prod?.name ?? 'Product'}
                      </p>
                      <p className="text-xs text-text-secondary">
                        {variant ? `${variant.name} × ` : 'Qty: '}
                        {item.quantity}
                      </p>
                    </div>
                    <span className="font-semibold shrink-0">
                      {formatPrice(item.pricePaise * item.quantity)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Coupon Code Option on Checkout / Buy Now Page */}
            <div className="pt-3 border-t border-border space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                <Tag className="h-3.5 w-3.5 text-primary" />
                <span>Promo / Coupon Code</span>
              </div>
              {couponCode ? (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs">
                  <span className="font-medium text-emerald-900">
                    Applied <strong>{couponCode}</strong> (-{formatPrice(couponDiscountPaise)})
                  </span>
                  <button
                    type="button"
                    disabled={applyingCoupon}
                    onClick={() => void handleRemoveCoupon()}
                    className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleApplyCoupon();
                      }
                    }}
                    placeholder="Enter coupon code (e.g. WELCOME10)"
                    aria-label="Coupon code"
                    className="flex-1 rounded-lg border border-border bg-white px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-primary"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={applyingCoupon}
                    onClick={() => void handleApplyCoupon()}
                  >
                    Apply
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-2 text-sm pt-3 border-t border-border">
              <div className="flex justify-between text-text-secondary">
                <span>Subtotal</span>
                <span>{formatPrice(subtotalPaise)}</span>
              </div>
              {couponDiscountPaise > 0 && (
                <div className="flex justify-between text-success font-medium">
                  <span>Coupon ({couponCode})</span>
                  <span>-{formatPrice(couponDiscountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between text-text-secondary">
                <span>Shipping</span>
                <span>{shippingPaise === 0 ? 'FREE' : formatPrice(shippingPaise)}</span>
              </div>
              {codFee > 0 && (
                <div className="flex justify-between text-text-secondary">
                  <span>COD Handling Fee</span>
                  <span>{formatPrice(codFee)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-text-primary pt-3 border-t border-border">
                <span>Final Payable Amount</span>
                <span>{formatPrice(finalTotal)}</span>
              </div>
            </div>

            <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
              {paymentMethod === 'razorpay'
                ? `Place Demo Razorpay Order (${formatPrice(finalTotal)})`
                : `Place COD Order (${formatPrice(finalTotal)})`}
            </Button>

            <p className="text-[11px] text-text-secondary flex items-center justify-center gap-1.5 text-center">
              <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
              {env.dataMode === 'api'
                ? 'Prices, coupons & stock are validated securely from the store catalog.'
                : 'Demonstration mode: orders save locally in your browser.'}
            </p>
          </div>
        </div>
      </form>
    </div>
  );
};
