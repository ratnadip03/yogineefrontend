import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Heart } from 'lucide-react';
import toast from 'react-hot-toast';
import { ProductGrid, ProductVisual } from '../../components/product';
import { CustomerReviewsSection } from '../../components/home';
import { useProduct, useRelatedProducts } from '../../hooks';
import { useCartStore, useWishlistStore } from '../../stores';
import { formatPrice } from '../../utils';

/**
 * Exact visual port of Horizons `apps/web/src/components/product-detail.tsx`
 * + `apps/web/src/routes/product.$handle.tsx`,
 * wired to Antigravity product variants, stock, cart store, and wishlist store.
 */
export const ProductDetailPage: React.FC = () => {
  const { slug = '' } = useParams();
  const navigate = useNavigate();

  const { data: product, isLoading } = useProduct(slug);
  const { data: related = [] } = useRelatedProducts(product?.id ?? '');

  const addItem = useCartStore((s) => s.addItem);
  const { isInWishlist, toggleItem } = useWishlistStore();

  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(undefined);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);

  useEffect(() => {
    if (product) {
      const def = product.variants.find((v) => v.isDefault) ?? product.variants[0];
      setSelectedVariantId(def?.id);
      setQuantity(1);
      setAdded(false);
      setSelectedImageIdx(0);
    }
  }, [product]);

  if (isLoading) {
    return (
      <main className="page-shell">
        <p>Loading ritual…</p>
      </main>
    );
  }

  if (!product) {
    return (
      <main className="page-shell empty-state">
        <h1>Product not found.</h1>
        <p>This product is no longer available.</p>
        <Link className="primary-button" to="/shop">
          Back to the collection
        </Link>
      </main>
    );
  }

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];
  const pricePaise = activeVariant ? activeVariant.pricePaise : product.pricePaise;
  const stock = activeVariant ? activeVariant.stock : product.stock;
  const wishlisted = isInWishlist(product.id);
  const activeImage = product.images[selectedImageIdx] || product.images[0];

  const handleAdd = async () => {
    if (stock <= 0) return;
    setAdded(true);
    try {
      await addItem(product.id, activeVariant?.id, quantity, {
        pricePaise,
        mrpPaise: activeVariant ? activeVariant.mrpPaise : product.mrpPaise,
      });
      toast.success(`Added ${product.name} to bag`);
    } catch (err) {
      setAdded(false);
      toast.error(err instanceof Error ? err.message : 'Unable to add to bag');
    }
  };

  const handleBuyNow = async () => {
    if (stock <= 0) return;
    try {
      await addItem(product.id, activeVariant?.id, quantity, {
        pricePaise,
        mrpPaise: activeVariant ? activeVariant.mrpPaise : product.mrpPaise,
      });
      navigate('/checkout');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to proceed to checkout');
    }
  };

  const handleWishlist = async () => {
    const saved = await toggleItem(product.id);
    toast.success(saved ? 'Saved to wishlist' : 'Removed from wishlist');
  };

  return (
    <>
      <main className="page-shell">
        <div className="breadcrumb">
          <Link to="/shop">The collection</Link> / {product.name}
        </div>

        <section className="detail-grid">
          <div>
            {activeImage ? (
              <img
                className="detail-image"
                src={activeImage}
                alt={product.name}
                width={700}
                height={700}
              />
            ) : (
              <div className="detail-image">
                <ProductVisual
                  name={product.name}
                  categoryId={product.categoryId}
                  variantLabel={activeVariant?.name}
                />
              </div>
            )}

            {product.images.length > 1 && (
              <div className="thumbnails">
                {product.images.map((im, idx) => (
                  <button key={im} type="button" onClick={() => setSelectedImageIdx(idx)}>
                    <img src={im} alt={`Another view of ${product.name}`} width={70} height={70} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="detail-copy">
            <span className="eyebrow">An everyday Ayurvedic ritual</span>
            <h1>{product.name}</h1>
            <p className="price">{formatPrice(pricePaise)}</p>

            <div className="rich-text">
              <p>{product.description}</p>
            </div>

            {product.variants.length > 0 && (
              <fieldset className="option-row">
                <legend>Pack size</legend>
                {product.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    disabled={v.stock <= 0}
                    aria-pressed={activeVariant?.id === v.id}
                    onClick={() => {
                      setSelectedVariantId(v.id);
                      setAdded(false);
                      setQuantity(1);
                    }}
                  >
                    {v.name}
                  </button>
                ))}
              </fieldset>
            )}

            <div className="buy-row">
              <label>
                Quantity
                <input
                  aria-label="Quantity"
                  type="number"
                  min={1}
                  max={Math.max(1, stock)}
                  value={quantity}
                  onChange={(e) => {
                    setQuantity(Math.max(1, Math.min(Math.max(1, stock), Number(e.target.value) || 1)));
                    setAdded(false);
                  }}
                />
              </label>

              <button
                type="button"
                className="primary-button"
                disabled={stock <= 0}
                onClick={() => void handleAdd()}
              >
                {stock <= 0
                  ? 'Currently unavailable'
                  : added
                    ? 'Added to your bag'
                    : 'Add to bag'}
              </button>

              {stock > 0 && (
                <button
                  type="button"
                  className="primary-button"
                  style={{ background: 'var(--gold)', color: 'var(--ink)' }}
                  onClick={() => void handleBuyNow()}
                >
                  Buy now
                </button>
              )}

              <button
                type="button"
                className="wishlist-toggle"
                aria-pressed={wishlisted}
                aria-label="Save to wishlist"
                onClick={() => void handleWishlist()}
              >
                <Heart size={18} />
              </button>
            </div>

            {added && (
              <p role="status">
                Your ritual is in the bag.{' '}
                <Link className="text-link" to="/cart">
                  View bag &rarr;
                </Link>
              </p>
            )}

            <p className="care-note">
              A moment of care, inspired by nature. Read the pack directions before use. Individual
              experiences may vary.
            </p>

            {product.ingredients && (
              <details>
                <summary>Ingredients</summary>
                <div className="rich-text">
                  <p>{product.ingredients}</p>
                </div>
              </details>
            )}

            {product.usage && (
              <details>
                <summary>How to use</summary>
                <div className="rich-text">
                  <p>{product.usage}</p>
                </div>
              </details>
            )}

            {product.additionalDetails && (
              <details>
                <summary>Packaging &amp; origin</summary>
                <div className="rich-text">
                  <p>{product.additionalDetails}</p>
                </div>
              </details>
            )}

            <details>
              <summary>Care &amp; safety</summary>
              <p>
                {product.safetyInfo ||
                  'Patch test topical products before use. For wellness products, consult a qualified healthcare professional, especially during pregnancy or when taking medication. Not intended to diagnose, treat, cure or prevent disease.'}
              </p>
            </details>

            <details>
              <summary>Delivery &amp; returns</summary>
              <p>
                Available delivery options, charges and payment methods are displayed at checkout.{' '}
                <Link to="/info#shipping" onClick={(e) => { e.preventDefault(); navigate('/info#shipping'); }}>
                  Read the shopping guide.
                </Link>
              </p>
            </details>
          </div>
        </section>
      </main>

      <CustomerReviewsSection />

      {related.filter((p) => !p.name.includes('[Demo Placeholder]') && p.status === 'published').length > 0 && (
        <section className="collection">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Pair with your ritual</span>
              <h2>You may also <em>like.</em></h2>
            </div>
          </div>
          <ProductGrid products={related.filter((p) => !p.name.includes('[Demo Placeholder]') && p.status === 'published')} />
        </section>
      )}
    </>
  );
};
