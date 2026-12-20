'use client';

import React, { useEffect } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { createPortal } from 'react-dom';
import { buttonStyles, floatingStyles } from '@/components/ui/controlStyles';
import { useFocusTrap, useEscapeKey, useReducedMotion } from '@/hooks/useAccessibility';
import { cn } from '@/lib/utils';

// Modal sizes
export type ModalSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'full';

// Modal variants
export type ModalVariant = 'default' | 'centered' | 'slide-over' | 'bottom-sheet';

// Modal component props
interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  size?: ModalSize;
  variant?: ModalVariant;
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
  showCloseButton?: boolean;
  className?: string;
  overlayClassName?: string;
  contentClassName?: string;
  footer?: ReactNode;
  persistent?: boolean;
  zIndex?: number;
}

// Size configurations
const SIZE_CONFIG: Record<ModalSize, string> = {
  xs: 'max-w-xs',
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  full: 'max-w-full mx-4',
};

// Animation variants
const BACKDROP_VARIANTS = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
};

const MODAL_VARIANTS = {
  default: {
    hidden: { opacity: 0, scale: 0.95, y: 20 },
    visible: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.95, y: 20 },
  },
  centered: {
    hidden: { opacity: 0, scale: 0.8 },
    visible: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.8 },
  },
  slideOver: {
    hidden: { opacity: 0, x: '100%' },
    visible: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: '100%' },
  },
  bottomSheet: {
    hidden: { opacity: 0, y: '100%' },
    visible: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: '100%' },
  },
};

export default function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  size = 'md',
  variant = 'default',
  closeOnOverlayClick = true,
  closeOnEscape = true,
  showCloseButton = true,
  className = '',
  overlayClassName = '',
  contentClassName = '',
  footer,
  persistent = false,
  zIndex = 50,
}: ModalProps) {
  // Accessibility hooks
  const modalId = React.useId();
  const titleId = React.useId();
  const descriptionId = React.useId();
  const focusTrapRef = useFocusTrap<HTMLDivElement>(isOpen);
  const prefersReducedMotion = useReducedMotion();

  // Handle escape key
  useEscapeKey(() => {
    if (closeOnEscape && !persistent) {
      onClose();
    }
  }, isOpen);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      const previous = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = previous;
      };
    }
  }, [isOpen]);

  // Handle overlay click
  const handleOverlayClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && closeOnOverlayClick && !persistent) {
      onClose();
    }
  };

  // Handle close button click
  const handleCloseClick = () => {
    if (!persistent) {
      onClose();
    }
  };

  // Get animation variants based on variant
  const getModalVariants = () => {
    switch (variant) {
      case 'centered':
        return MODAL_VARIANTS.centered;
      case 'slide-over':
        return MODAL_VARIANTS.slideOver;
      case 'bottom-sheet':
        return MODAL_VARIANTS.bottomSheet;
      default:
        return MODAL_VARIANTS.default;
    }
  };

  // Get container classes based on variant
  const getContainerClasses = () => {
    const baseClasses = 'fixed inset-0 flex';

    switch (variant) {
      case 'slide-over':
        return `${baseClasses} justify-end`;
      case 'bottom-sheet':
        return `${baseClasses} items-end justify-center`;
      case 'centered':
        return `${baseClasses} items-center justify-center`;
      default:
        return `${baseClasses} items-center justify-center p-4`;
    }
  };

  // Get modal classes based on variant and size
  const getModalClasses = () => {
    const baseClasses = `relative flex flex-col ${floatingStyles()}`;

    switch (variant) {
      case 'slide-over':
        return `${baseClasses} h-full w-full max-w-md`;
      case 'bottom-sheet':
        return `${baseClasses} max-h-[90dvh] w-full max-w-lg mx-4 mb-4`;
      default:
        return `${baseClasses} max-h-[90dvh] w-full ${SIZE_CONFIG[size]}`;
    }
  };

  if (!isOpen) return null;

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <div className={`fixed inset-0 z-${zIndex} ${className}`} style={{ zIndex }}>
          {/* Backdrop */}
          <motion.div
            variants={BACKDROP_VARIANTS}
            initial={prefersReducedMotion ? false : 'hidden'}
            animate="visible"
            exit={prefersReducedMotion ? undefined : 'hidden'}
            transition={prefersReducedMotion ? { duration: 0 } : undefined}
            aria-hidden="true"
            className={`pointer-events-none fixed inset-0 bg-overlay ${
              prefersReducedMotion ? '' : 'transition-opacity'
            } ${overlayClassName}`}
          />

          {/* Modal container */}
          {/* Clicking the backdrop is a pointer shortcut; Escape and the close button cover the keyboard. */}
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
          <div className={getContainerClasses()} onClick={handleOverlayClick}>
            <motion.div
              id={modalId}
              ref={focusTrapRef}
              variants={getModalVariants()}
              initial={prefersReducedMotion ? false : 'hidden'}
              animate="visible"
              exit={prefersReducedMotion ? undefined : 'exit'}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : { type: 'spring', damping: 25, stiffness: 500 }
              }
              className={cn(getModalClasses(), contentClassName)}
              role="dialog"
              aria-modal="true"
              aria-labelledby={title ? titleId : undefined}
              aria-describedby={description ? descriptionId : undefined}
            >
              {/* Header */}
              {(title || showCloseButton) && (
                <div
                  className={`flex shrink-0 items-start justify-between p-6 ${
                    variant === 'bottom-sheet' ? 'pb-4' : 'border-b border-border'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    {title && (
                      <h3 id={titleId} className="font-display text-xl font-black text-foreground">
                        {title}
                      </h3>
                    )}
                    {description && (
                      <p id={descriptionId} className="mt-1 text-sm text-muted-foreground">
                        {description}
                      </p>
                    )}
                  </div>

                  {showCloseButton && (
                    <button
                      type="button"
                      onClick={handleCloseClick}
                      className={cn(
                        buttonStyles({ variant: 'ghost', size: 'md' }),
                        'ml-4 w-11 shrink-0 px-0'
                      )}
                      aria-label="Close modal"
                    >
                      <X aria-hidden="true" className="w-6 h-6" />
                    </button>
                  )}
                </div>
              )}

              {/* Content */}
              <div
                className={`min-h-0 flex-1 overflow-y-auto ${
                  (title || showCloseButton) && !footer
                    ? 'p-6 pt-0'
                    : (title || showCloseButton) && footer
                      ? 'px-6'
                      : !footer
                        ? 'p-6'
                        : 'px-6 pt-6'
                }`}
              >
                {children}
              </div>

              {/* Footer */}
              {footer && (
                <div
                  className={`shrink-0 px-6 py-4 ${
                    variant === 'bottom-sheet' ? 'pt-4' : 'border-t border-border'
                  }`}
                >
                  {footer}
                </div>
              )}
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );

  // Render in portal to avoid z-index issues
  if (typeof window !== 'undefined') {
    return createPortal(modalContent, document.body);
  }

  return null;
}
