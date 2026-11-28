import React from 'react';
import { cn } from '../../utils';

export interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'dark' | 'light';
  logoUrl?: string;
}

const DEFAULT_SHAILAM_LOGO = '/assets/branding/shri-shailam-logo.png';

/**
 * Shri Shailam Ayurvedic Pharmacy emblem logo component.
 */
export const Logo: React.FC<LogoProps> = ({ size = 'md', variant = 'dark', logoUrl }) => {
  const iconBox =
    size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-14 w-14' : 'h-11 w-11';
  const titleCls =
    size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base sm:text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <img
        src={logoUrl || DEFAULT_SHAILAM_LOGO}
        alt="Shri Shailam Ayurvedic Pharmacy"
        className={cn(iconBox, 'object-contain rounded-full shrink-0')}
      />
      <div className="leading-none">
        <span
          className={cn(
            'font-heading font-bold tracking-tight block',
            titleCls,
            variant === 'light' ? 'text-white' : 'text-primary',
          )}
        >
          Shri Shailam
        </span>
        <span
          className={cn(
            'text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.16em] block mt-0.5',
            variant === 'light' ? 'text-gold-light' : 'text-text-secondary',
          )}
        >
          Ayurvedic Pharmacy
        </span>
      </div>
    </div>
  );
};
