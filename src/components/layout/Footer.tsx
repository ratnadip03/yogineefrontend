import React from 'react';
import { Link } from 'react-router-dom';

/**
 * Storefront footer with Shri Shailam Ayurvedic Pharmacy branding.
 */
export const Footer: React.FC = () => {
  return (
    <footer className="site-footer">
      <div>
        <Link to="/" className="footer-brand inline-flex items-center gap-3">
          <img
            src="/assets/branding/shri-shailam-logo.png"
            alt="Shri Shailam Ayurvedic Pharmacy"
            className="w-12 h-12 object-contain rounded-full"
          />
          <span>SHRI SHAILAM</span>
        </Link>
        <p>
          Ancient wisdom. Everyday wellbeing.
          <br />
          Shri Shailam Ayurvedic Pharmacy, India.
        </p>
      </div>
      <div>
        <span className="eyebrow">Explore</span>
        <Link to="/shop">The collection</Link>
        <Link to="/#philosophy">Our philosophy</Link>
        <Link to="/info">Care &amp; shopping guide</Link>
      </div>
      <div>
        <span className="eyebrow">Here to help</span>
        <Link to="/info#shipping">Shipping &amp; returns</Link>
        <Link to="/info#privacy">Privacy &amp; terms</Link>
        <Link to="/contact">Contact us</Link>
      </div>
      <div className="footer-bottom">
        © 2026 YOGINEE HEALTHCARE <span>A little ritual. A lasting connection.</span>
      </div>
    </footer>
  );
};
