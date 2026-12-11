import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';
import { IconUser } from './icons';
import { initials } from './initials';

export type AvatarProps = {
  name: string;
  /** Photo URL. While it loads, or when it fails, the initials show instead. */
  src?: string;
  size?: 'sm' | 'md' | 'lg';
  shape?: 'square' | 'circle';
  /** Native hover tooltip; defaults to the name, "" turns it off. */
  title?: string;
  /** Omit from accessibility tree when adjacent visible text already names the user. */
  decorative?: boolean;
};

/** Photo, else initials of the first + last word, else a person icon. */
export function Avatar({ name, src, size = 'md', shape = 'square', title, decorative }: AvatarProps) {
  const { t } = useTranslation('shared');
  const [img, setImg] = useState<{ src: string; ok: boolean }>();
  const cur = img?.src === src ? img : undefined;
  const loaded = cur?.ok === true;
  const failed = cur?.ok === false;
  const label = name.trim() || t('user');
  const text = initials(name);
  return (
    <span
      className={cx('dtx-avatar', size !== 'md' && `dtx-avatar--${size}`, shape === 'circle' && 'dtx-avatar--circle')}
      title={decorative ? undefined : (title ?? label)}
      aria-label={decorative ? undefined : label}
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? 'true' : undefined}
      data-initials={!loaded && text ? text : undefined}
    >
      {!loaded && !text && <IconUser aria-hidden="true" />}
      {src && !failed && (
        <img
          src={src}
          alt=""
          onLoad={() => setImg({ src, ok: true })}
          onError={() => setImg({ src, ok: false })}
        />
      )}
    </span>
  );
}
