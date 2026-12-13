'use client';

import React from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { motion } from 'framer-motion';

// Badge variants
export type BadgeVariant =
  'default' | 'secondary' | 'success' | 'danger' | 'warning' | 'info' | 'outline' | 'ghost';

// Badge sizes
export type BadgeSize = 'xs' | 'sm' | 'md' | 'lg';

// Badge shapes
export type BadgeShape = 'rounded' | 'pill' | 'square';

// Component props
interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  size?: BadgeSize;
  shape?: BadgeShape;
  icon?: React.ComponentType<{ className?: string }>;
  dot?: boolean;
  removable?: boolean;
  onRemove?: () => void;
  removeLabel?: string;
  className?: string;
  animate?: boolean;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  style?: React.CSSProperties;
}

// Variant configurations
const VARIANT_CONFIG = {
  default: {
    background: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    hover: 'hover:brightness-95',
  },
  secondary: {
    background: 'bg-foreground',
    text: 'text-background',
    border: 'border-foreground',
    hover: 'hover:bg-foreground/85',
  },
  success: {
    background: 'bg-success-soft',
    text: 'text-success',
    border: 'border-success/30',
    hover: 'hover:brightness-95',
  },
  danger: {
    background: 'bg-destructive-soft',
    text: 'text-destructive-text',
    border: 'border-destructive-text/30',
    hover: 'hover:brightness-95',
  },
  warning: {
    background: 'bg-warning-soft',
    text: 'text-warning-text',
    border: 'border-warning',
    hover: 'hover:brightness-95',
  },
  info: {
    background: 'bg-secondary',
    text: 'text-secondary-foreground',
    border: 'border-secondary-foreground/30',
    hover: 'hover:bg-secondary/80',
  },
  outline: {
    background: 'bg-transparent',
    text: 'text-foreground',
    border: 'border-border border',
    hover: 'hover:bg-muted',
  },
  ghost: {
    background: 'bg-transparent',
    text: 'text-muted-foreground',
    border: 'border-transparent',
    hover: 'hover:bg-muted',
  },
};

// Size configurations
const SIZE_CONFIG = {
  xs: {
    padding: 'px-2 py-0.5',
    text: 'text-xs',
    icon: 'w-3 h-3',
    dot: 'w-1.5 h-1.5',
    remove: 'w-3 h-3 ml-1',
  },
  sm: {
    padding: 'px-2.5 py-0.5',
    text: 'text-sm',
    icon: 'w-4 h-4',
    dot: 'w-2 h-2',
    remove: 'w-3 h-3 ml-1.5',
  },
  md: {
    padding: 'px-3 py-1',
    text: 'text-sm',
    icon: 'w-4 h-4',
    dot: 'w-2.5 h-2.5',
    remove: 'w-4 h-4 ml-2',
  },
  lg: {
    padding: 'px-4 py-1.5',
    text: 'text-base',
    icon: 'w-5 h-5',
    dot: 'w-3 h-3',
    remove: 'w-4 h-4 ml-2',
  },
};

// Shape configurations
const SHAPE_CONFIG = {
  rounded: 'rounded-md',
  pill: 'rounded-full',
  square: 'rounded-none',
};

export default function Badge({
  children,
  variant = 'default',
  size = 'sm',
  shape = 'rounded',
  icon: IconComponent,
  dot = false,
  removable = false,
  onRemove,
  removeLabel,
  className = '',
  animate = false,
  href,
  onClick,
  disabled = false,
  style,
}: BadgeProps) {
  const variantConfig = VARIANT_CONFIG[variant];
  const sizeConfig = SIZE_CONFIG[size];
  const shapeConfig = SHAPE_CONFIG[shape];

  const isInteractive = href || onClick;
  const isClickable = !disabled && isInteractive;
  const accessibleRemoveLabel =
    removeLabel ??
    (typeof children === 'string' || typeof children === 'number'
      ? `Remove ${children}`
      : 'Remove badge');

  // Base classes
  const baseClasses = `
    inline-flex items-center font-medium
    ${sizeConfig.padding} ${sizeConfig.text} ${shapeConfig}
    ${variantConfig.background} ${variantConfig.text} ${variantConfig.border}
    ${
      isClickable
        ? `${variantConfig.hover} cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background`
        : ''
    }
    ${disabled ? 'opacity-50 cursor-not-allowed' : ''}
    ${className}
  `;

  // Handle click
  const handleClick = () => {
    if (!disabled && onClick) {
      onClick();
    }
  };

  // Handle remove
  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onRemove) {
      onRemove();
    }
  };

  // Content
  const content = (
    <>
      {/* Dot indicator */}
      {dot && <span className={`${sizeConfig.dot} rounded-full bg-current opacity-75 mr-1.5`} />}

      {/* Icon */}
      {IconComponent && (
        <IconComponent
          aria-hidden="true"
          className={`${sizeConfig.icon} ${children ? 'mr-1' : ''}`}
        />
      )}

      {/* Text content */}
      {children && <span>{children}</span>}

      {/* Remove button */}
      {removable && (
        <button
          type="button"
          onClick={handleRemove}
          className={`${sizeConfig.remove} text-current hover:text-opacity-70 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background`}
          aria-label={accessibleRemoveLabel}
        >
          <X aria-hidden="true" className="w-full h-full" />
        </button>
      )}
    </>
  );

  // Render as link
  if (href && !disabled) {
    const BadgeElement = (
      <a href={href} className={baseClasses} style={style}>
        {content}
      </a>
    );

    return animate ? (
      <motion.div
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.8 }}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
      >
        {BadgeElement}
      </motion.div>
    ) : (
      BadgeElement
    );
  }

  // Render as button or div
  const BadgeElement = isClickable ? (
    <button type="button" onClick={handleClick} className={baseClasses} style={style}>
      {content}
    </button>
  ) : (
    <span className={baseClasses} style={style}>
      {content}
    </span>
  );

  return animate ? (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      whileHover={isClickable ? { scale: 1.05 } : undefined}
      whileTap={isClickable ? { scale: 0.95 } : undefined}
    >
      {BadgeElement}
    </motion.div>
  ) : (
    BadgeElement
  );
}

// Status badge component
interface StatusBadgeProps {
  status: 'online' | 'offline' | 'away' | 'busy';
  size?: BadgeSize;
  showText?: boolean;
  className?: string;
}

export function StatusBadge({
  status,
  size = 'sm',
  showText = false,
  className = '',
}: StatusBadgeProps) {
  const statusConfig = {
    online: { variant: 'success' as const, text: 'Online', dotClass: 'bg-success' },
    offline: { variant: 'default' as const, text: 'Offline', dotClass: 'bg-muted-foreground' },
    away: { variant: 'warning' as const, text: 'Away', dotClass: 'bg-warning-text' },
    busy: { variant: 'danger' as const, text: 'Busy', dotClass: 'bg-destructive' },
  };

  const config = statusConfig[status];

  if (showText) {
    return (
      <Badge variant={config.variant} size={size} shape="pill" dot className={className}>
        {config.text}
      </Badge>
    );
  }

  return (
    <span className={`inline-block rounded-full ${className}`}>
      <span className="sr-only">{config.text}</span>
      <span
        aria-hidden="true"
        className={`block rounded-full ${config.dotClass} ${
          size === 'xs'
            ? 'w-2 h-2'
            : size === 'sm'
              ? 'w-2.5 h-2.5'
              : size === 'md'
                ? 'w-3 h-3'
                : 'w-4 h-4'
        }`}
      />
    </span>
  );
}
