import logoHorizontal from './assets/logo-horizontal.svg';
import logoHorizontalWhite from './assets/logo-horizontal-white.svg';

const LOGOS = {
  horizontal: logoHorizontal,
  'horizontal-white': logoHorizontalWhite,
  square: `${process.env.PUBLIC_URL || ''}/brand/logo-square.svg`,
} as const;

export type LogoVariant = keyof typeof LOGOS;

/**
 * Official DIGI-TEXX logo files, never recoloured (brand rule).
 * Minimum screen floor: 120px horizontal, 38px square.
 */
export function Logo({ variant = 'horizontal', width }: { variant?: LogoVariant; width?: number }) {
  const square = variant === 'square';
  const w = Math.max(width ?? (square ? 38 : 150), square ? 38 : 120);
  return (
    <img
      src={LOGOS[variant]}
      alt="DIGI-TEXX"
      width={w}
      height={square ? w : undefined}
      style={{ display: 'block', height: square ? w : 'auto' }}
    />
  );
}
