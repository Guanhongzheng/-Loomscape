'use client';

import Link from 'next/link';
import type { ComponentProps, PointerEvent as ReactPointerEvent } from 'react';
import { buttonClassName, type ButtonSize, type ButtonVariant } from './button';
import { useMagneticMotion } from './magnetic';

export type ButtonLinkProps = ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

/** The navigation counterpart of Button, sharing its classes and magnet effect. */
export function ButtonLink({
  variant = 'primary',
  size = 'md',
  className,
  style,
  onPointerMove,
  onPointerLeave,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  ...props
}: ButtonLinkProps) {
  const magnetic = useMagneticMotion<HTMLAnchorElement>();

  const handlePointerMove = (event: ReactPointerEvent<HTMLAnchorElement>) => {
    magnetic.onPointerMove(event);
    onPointerMove?.(event);
  };
  const handlePointerLeave = (event: ReactPointerEvent<HTMLAnchorElement>) => {
    magnetic.onPointerLeave();
    onPointerLeave?.(event);
  };
  const handlePointerDown = (event: ReactPointerEvent<HTMLAnchorElement>) => {
    magnetic.onPointerDown(event);
    onPointerDown?.(event);
  };
  const handlePointerUp = (event: ReactPointerEvent<HTMLAnchorElement>) => {
    magnetic.onPointerUp(event);
    onPointerUp?.(event);
  };
  const handlePointerCancel = (event: ReactPointerEvent<HTMLAnchorElement>) => {
    magnetic.onPointerCancel();
    onPointerCancel?.(event);
  };

  return (
    <Link
      className={buttonClassName({
        variant,
        size,
        className: typeof className === 'string' ? className : undefined,
      })}
      style={style}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      {...props}
    />
  );
}
