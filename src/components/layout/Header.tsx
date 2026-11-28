import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ChevronDown, Heart, LogOut, Menu, Package, Search, ShoppingBag, User, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAnnouncements, useCategories, useSettings } from '../../hooks';
import { useAuthStore, useCartStore } from '../../stores';

/**
 * Two-tier Storefront Top Header matching the user's reference bar:
 * Row 1: Shri Shailam emblem logo, wide search box, wishlist, bag + gold count pill, and amber Login/Sign Up CTA.
 * Row 2: Centered uppercase navigation bar with All Products dropdown and genuine Yoginee sections.
 */
export const Header: React.FC = () => {
  const navigate = useNavigate();
  const { data: announcements = [] } = useAnnouncements();
  const { data: categories = [] } = useCategories();
  const { data: settings } = useSettings();
  const itemCount = useCartStore((s) => s.itemCount);
  const isLoading = useCartStore((s) => s.isLoading);
  const { customer, isAuthenticated, logoutCustomer } = useAuthStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [productsMenuOpen, setProductsMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [headerHidden, setHeaderHidden] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const productsMenuRef = useRef<HTMLDivElement>(null);
  const lastScrollYRef = useRef(0);

  const announcementText =
    announcements[0]?.text || 'Rooted in Ayurveda. Crafted for your everyday.';
  const showAnnouncement = settings?.announcementEnabled ?? true;

  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    lastScrollYRef.current = window.scrollY || 0;
    const onScroll = () => {
      const currentY = window.scrollY || 0;
      const delta = currentY - lastScrollYRef.current;

      if (currentY <= 40) {
        setHeaderHidden(false);
      } else if (delta > 6 && currentY > 110) {
        setHeaderHidden(true);
        setProductsMenuOpen(false);
        setAccountMenuOpen(false);
        setMenuOpen(false);
      } else if (delta < -4) {
        setHeaderHidden(false);
      }

      lastScrollYRef.current = currentY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
      if (productsMenuRef.current && !productsMenuRef.current.contains(event.target as Node)) {
        setProductsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    closeMenu();
    if (q) {
      navigate(`/search?q=${encodeURIComponent(q)}`);
    } else {
      navigate('/shop');
    }
  };

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    setMenuOpen(false);
    await logoutCustomer();
    toast.success('Signed out successfully.');
    navigate('/', { replace: true });
  };

  return (
    <>
      {showAnnouncement && <div className="announcement">{announcementText}</div>}
      <header className={`site-header mb-topbar-wrapper ${headerHidden ? 'mb-header-hidden' : ''}`}>
        {/* Top Utility Bar */}
        <div className="mb-topbar-main">
          <div className="mb-topbar-left">
            <Link className="brand mb-brand-logo" to="/" onClick={closeMenu} aria-label="Yoginee Haircare Home">
              <img
                src="/assets/branding/shri-shailam-logo.png"
                alt="Shri Shailam"
                className="mb-logo-img"
              />
              <span className="mb-brand-text">Yoginee Haircare</span>
            </Link>

            <form className="mb-search-form mb-search-desktop" onSubmit={handleSearchSubmit} role="search">
              <Search size={17} className="mb-search-icon" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Type a product name, e.g. Bhringa Oil."
                aria-label="Search products"
                className="mb-search-input"
              />
            </form>
          </div>

          <div className="header-actions mb-header-actions">
            <Link to="/wishlist" aria-label="Wishlist" className="mb-icon-btn">
              <Heart size={20} />
            </Link>

            <Link to="/cart" className="bag mb-bag-btn" aria-label="Shopping bag">
              <ShoppingBag size={22} strokeWidth={1.75} />
              <span className="mb-bag-count">{isLoading && itemCount === 0 ? '0' : itemCount}</span>
            </Link>

            {isAuthenticated && customer ? (
              <div className="relative flex items-center" ref={accountMenuRef}>
                <button
                  type="button"
                  aria-label="Customer account menu"
                  aria-expanded={accountMenuOpen}
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  className="mb-login-btn"
                >
                  <User size={15} />
                  <span>{customer.name.split(' ')[0]}</span>
                  <ChevronDown size={14} />
                </button>

                {accountMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-[calc(100%+10px)] w-56 bg-white border border-[#e5e7eb] rounded-md shadow-lg py-2 z-50 text-[13px] text-[#1d1916]"
                  >
                    <div className="px-4 py-2 border-b border-[#eef0f4]">
                      <p className="font-semibold truncate">{customer.name}</p>
                      <p className="text-[11px] text-[#6b7280] truncate">{customer.email}</p>
                    </div>
                    <Link
                      to="/account"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 hover:bg-[#f3f4f6]"
                    >
                      <User size={14} /> My Account
                    </Link>
                    <Link
                      to="/account/orders"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 hover:bg-[#f3f4f6]"
                    >
                      <Package size={14} /> My Orders
                    </Link>
                    <Link
                      to="/wishlist"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 hover:bg-[#f3f4f6]"
                    >
                      <Heart size={14} /> Wishlist
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="w-full flex items-center gap-2 px-4 py-2 text-left text-[#b91c1c] hover:bg-[#fef2f2] border-t border-[#eef0f4] mt-1 cursor-pointer"
                    >
                      <LogOut size={14} /> Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" className="mb-login-btn" aria-label="Login or Sign Up">
                Login/Sign Up
              </Link>
            )}

            <button
              type="button"
              className="mobile-toggle"
              aria-expanded={menuOpen}
              aria-label="Toggle navigation"
              onClick={() => setMenuOpen((o) => !o)}
            >
              {menuOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>

        {/* Mobile Search Bar */}
        <div className="mb-search-mobile-wrap">
          <form className="mb-search-form" onSubmit={handleSearchSubmit} role="search">
            <Search size={16} className="mb-search-icon" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Type a product name, e.g. Bhringa Oil."
              aria-label="Search products"
              className="mb-search-input"
            />
          </form>
        </div>

        {/* Secondary Centered Category Bar */}
        <nav className="desktop-nav mb-subnav" aria-label="Primary navigation">
          <NavLink to="/" end>
            HOME
          </NavLink>
          <div className="relative" ref={productsMenuRef}>
            <button
              type="button"
              className="mb-nav-dropdown-trigger"
              aria-expanded={productsMenuOpen}
              onClick={() => setProductsMenuOpen((o) => !o)}
            >
              <span>ALL PRODUCTS</span>
              <ChevronDown size={14} />
            </button>
            {productsMenuOpen && (
              <div className="mb-nav-dropdown" role="menu">
                <Link to="/shop" onClick={() => setProductsMenuOpen(false)}>
                  All Products
                </Link>
                {categories.map((cat) => (
                  <Link
                    key={cat.id}
                    to={`/shop?category=${encodeURIComponent(cat.slug || cat.id)}`}
                    onClick={() => setProductsMenuOpen(false)}
                  >
                    {cat.name}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <NavLink to="/shop?category=hair">HAIR RITUALS</NavLink>
          <NavLink to="/shop?category=wellness">WELLNESS</NavLink>
          <Link to="/#brand-story">OUR STORY</Link>
          <NavLink to="/info">AUTHENTICITY</NavLink>
          <NavLink to="/contact">CONTACT US</NavLink>
        </nav>

        {menuOpen && (
          <nav className="mobile-nav">
            <Link onClick={closeMenu} to="/">
              Home
            </Link>
            <Link onClick={closeMenu} to="/shop">
              All Products
            </Link>
            <Link onClick={closeMenu} to="/shop?category=hair">
              Hair Rituals
            </Link>
            <Link onClick={closeMenu} to="/shop?category=wellness">
              Wellness
            </Link>
            <Link onClick={closeMenu} to="/#brand-story">
              Our Story
            </Link>
            <Link onClick={closeMenu} to="/info">
              Authenticity
            </Link>
            <Link onClick={closeMenu} to="/contact">
              Contact Us
            </Link>
            {isAuthenticated && customer ? (
              <>
                <Link onClick={closeMenu} to="/account">
                  My Account
                </Link>
                <Link onClick={closeMenu} to="/account/orders">
                  My Orders
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="text-left text-[#8b2f24]"
                >
                  Sign out ({customer.name.split(' ')[0]})
                </button>
              </>
            ) : (
              <>
                <Link onClick={closeMenu} to="/login">
                  Login / Sign Up
                </Link>
                <Link onClick={closeMenu} to="/signup">
                  Create account
                </Link>
              </>
            )}
          </nav>
        )}
      </header>
    </>
  );
};
