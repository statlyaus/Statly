'use client';

import React, { useEffect } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { buttonStyles, floatingStyles } from '@/components/ui/controlStyles';
import { useFocusTrap, useEscapeKey } from '@/hooks/useAccessibility';
import { cn } from '@/lib/utils';

// Modal sizes
export type ModalSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'full';

// Modal component props
interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  size?: ModalSize;
  /** A bottom sheet sits on the bottom edge and slides up from it. */
  variant?: 'default' | 'bottom-sheet';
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

  if (!isOpen) return null;

  const isSheet = variant === 'bottom-sheet';

  const modalContent = (
    <div className={`fixed inset-0 z-${zIndex} ${className}`} style={{ zIndex }}>
      {/* Backdrop */}
      <div
        aria-hidden="true"
        className={`animate-in fade-in-0 pointer-events-none fixed inset-0 bg-overlay ${overlayClassName}`}
      />

      {/* Modal container */}
      {/* Clicking the backdrop is a pointer shortcut; Escape and the close button cover the keyboard. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        className={cn(
          'fixed inset-0 flex justify-center',
          isSheet ? 'items-end' : 'items-center p-4'
        )}
        onClick={handleOverlayClick}
      >
        <div
          id={modalId}
          ref={focusTrapRef}
          className={cn(
            floatingStyles(),
            'animate-in fade-in-0 relative flex max-h-[90dvh] w-full flex-col',
            isSheet
              ? 'slide-in-from-bottom mx-4 mb-4 max-w-lg'
              : cn('zoom-in-95', SIZE_CONFIG[size]),
            contentClassName
          )}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          aria-describedby={description ? descriptionId : undefined}
        >
          {/* Header */}
          {(title || showCloseButton) && (
            <div
              className={cn(
                'flex shrink-0 items-start justify-between p-6',
                isSheet ? 'pb-4' : 'border-b border-border'
              )}
            >
              <div className="min-w-0 flex-1">
                {title && (
                  <h3 id={titleId} className="heading-card text-foreground">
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
          {footer && <div className="shrink-0 border-t border-border px-6 py-4">{footer}</div>}
        </div>
      </div>
    </div>
  );

  // Render in portal to avoid z-index issues
  if (typeof window !== 'undefined') {
    return createPortal(modalContent, document.body);
  }

  return null;
}
