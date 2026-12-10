import { forwardRef } from 'react';
import { cn } from '../../lib/cn';

const VARIANT_CLASSES = {
  primary: 'bg-[var(--role-primary)] text-white shadow-[var(--shadow-sm)] hover:bg-[var(--role-primary-strong)] active:bg-[var(--role-primary-strong)]',
  secondary: 'bg-[var(--color-surface-2)] text-[var(--color-text-primary)] border border-[var(--color-border)] hover:bg-[var(--color-surface-3)]',
  ghost: 'bg-transparent text-[var(--color-text-secondary)] border border-transparent hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text-primary)]',
  danger: 'bg-[var(--color-danger)] text-white shadow-[var(--shadow-sm)] hover:brightness-95 active:brightness-90',
  success: 'bg-[var(--color-success)] text-white shadow-[var(--shadow-sm)] hover:brightness-95 active:brightness-90',
};

const SIZE_CLASSES = {
  sm: 'h-9 px-3 text-[var(--text-sm)]',
  md: 'h-10 px-4 text-[var(--text-base)]',
  lg: 'h-11 px-5 text-[var(--text-lg)]',
};

const Spinner = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 animate-spin text-current">
    <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="3" />
    <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

const Button = forwardRef(function Button(
  {
    children,
    className,
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled = false,
    leftIcon = null,
    rightIcon = null,
    fullWidth = false,
    type = 'button',
    ...rest
  },
  forwardedRef,
) {
  return (
    <button
      ref={forwardedRef}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'relative inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] font-semibold transition-colors duration-150',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        fullWidth && 'w-full',
        (disabled || loading) && 'cursor-not-allowed opacity-65',
        className,
      )}
      {...rest}
    >
      <span className={cn('inline-flex items-center gap-2', loading && 'opacity-0')}>
        {leftIcon && <span aria-hidden="true">{leftIcon}</span>}
        <span>{children}</span>
        {rightIcon && <span aria-hidden="true">{rightIcon}</span>}
      </span>
      {loading && <span className="absolute" aria-hidden="true"><Spinner /></span>}
    </button>
  );
});

export default Button;
