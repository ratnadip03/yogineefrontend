import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, ShoppingBag, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import { useCartStore } from '../../stores';
import type { Product } from '../../types';
import { formatPrice } from '../../utils';
import { ProductVisual } from './ProductVisual';

export interface ProductCardProps {
  product: Product;
  index?: number;
  categoryName?: string;
  className?: string;
}

const badgeLabel: Record<string, string> = {
  bestseller: 'Best Seller',
  new: 'New',
  sale: 'Offer',
  limited: 'Limited',
};

/**
 * Exact visual port of Horizons `<article className="product-card">`
 * wired to Antigravity Product domain model, integer-paise formatting,
 * and quick Add to Cart + Buy Now actions.
 */
export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  index = 0,
  categoryName,
  className,
}) => {
  const navigate = useNavigate();
  const addItem = useCartStore((s) => s.addItem);
  const [adding, setAdding] = useState(false);
  const [buying, setBuying] = useState(false);
  const [added, setAdded] = useState(false);

  const defaultVariant = product.variants.find((v) => v.isDefault) ?? product.variants[0];
  const activePrice = defaultVariant ? defaultVariant.pricePaise : product.pricePaise;
  const availableStock = defaultVariant ? defaultVariant.stock : product.stock;
  const ribbon = product.badge ? badgeLabel[product.badge] : '';

  const eyebrowLabel =
    categoryName === 'Ayurvedic Wellness' || product.name.includes('Wellness')
      ? 'Daily wellbeing'
      : categoryName || 'The haircare ritual';

  const handleAddToCart = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (availableStock <= 0 || adding || buying) return;
    setAdding(true);
    try {
      await addItem(product.id, defaultVariant?.id, 1);
      setAdded(true);
      toast.success(`${product.name} added to bag`);
      window.setTimeout(() => setAdded(false), 1800);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add item to bag');
    } finally {
      setAdding(false);
    }
  };

  const handleBuyNow = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (availableStock <= 0 || buying || adding) return;
    setBuying(true);
    try {
      await addItem(product.id, defaultVariant?.id, 1);
      navigate('/checkout');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to start checkout');
    } finally {
      setBuying(false);
    }
  };

  return (
    <article className={className ? `product-card ${className}` : 'product-card'}>
      <Link to={`/product/${product.slug}`} className="product-image">
        <span className="product-number">{String(index + 1).padStart(2, '0')}</span>
        {ribbon && <span className="product-ribbon">{ribbon}</span>}
        {product.images[0] ? (
          <img
            src={product.images[0]}
            alt={product.name}
            width={600}
            height={600}
            loading="lazy"
          />
        ) : (
          <ProductVisual
            name={product.name}
            categoryId={product.categoryId}
            variantLabel={defaultVariant?.name}
          />
        )}
        <span className="product-arrow">
          <ArrowUpRight size={19} />
        </span>
      </Link>
      <span className="eyebrow">{eyebrowLabel}</span>
      <div className="product-caption">
        <h3>
          <Link to={`/product/${product.slug}`}>{product.name}</Link>
        </h3>
        <span>{formatPrice(activePrice)}</span>
      </div>
      <div className="product-card-actions">
        <button
          type="button"
          className="card-btn card-btn-cart"
          disabled={availableStock <= 0 || adding || buying}
          onClick={(e) => void handleAddToCart(e)}
        >
          <ShoppingBag size={15} />
          {availableStock <= 0 ? 'Out of stock' : adding ? 'Adding...' : added ? 'Added' : 'Add to Cart'}
        </button>
        <button
          type="button"
          className="card-btn card-btn-buy"
          disabled={availableStock <= 0 || buying || adding}
          onClick={(e) => void handleBuyNow(e)}
        >
          <Zap size={15} />
          {buying ? 'Loading...' : 'Buy Now'}
        </button>
      </div>
    </article>
  );
};
