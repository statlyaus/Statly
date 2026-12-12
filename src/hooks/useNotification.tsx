'use client';

import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

import { buttonStyles, floatingStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export interface NotificationState {
  show: boolean;
  type: 'success' | 'error' | 'info';
  message: string;
}

export function useNotification() {
  const [notification, setNotification] = useState<NotificationState>({
    show: false,
    type: 'info',
    message: '',
  });

  const notificationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Success and info notices leave after `duration`. An error ignores `duration` and stays until it
   * is dismissed or replaced, so people can read it, select it and copy it (Apple HIG, Text views).
   */
  const showNotification = (type: NotificationState['type'], message: string, duration = 5000) => {
    // Clear any existing timer to prevent memory leaks
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
      notificationTimerRef.current = null;
    }

    setNotification({ show: true, type, message });
    if (type === 'error') return;

    // Store the new timer ID in the ref
    notificationTimerRef.current = setTimeout(() => {
      setNotification((prev) => ({ ...prev, show: false }));
      notificationTimerRef.current = null;
    }, duration);
  };

  const hideNotification = () => {
    // Clear any existing timer when manually hiding
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
      notificationTimerRef.current = null;
    }
    setNotification((prev) => ({ ...prev, show: false }));
  };

  // Cleanup timer on unmount to prevent memory leaks
  useEffect(() => {
    return () => {
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }
    };
  }, []);

  return {
    notification,
    showNotification,
    hideNotification,
  };
}

interface NotificationToastProps {
  notification: NotificationState;
  /** Required because an error never leaves on its own. */
  onDismiss: () => void;
  position?: 'top-right' | 'top-center' | 'top-left';
  className?: string;
}

export function NotificationToast({
  notification,
  onDismiss,
  position = 'top-right',
  className = '',
}: NotificationToastProps) {
  const positionClasses = {
    'top-right': 'top-4 right-4',
    'top-center': 'top-4 left-1/2 transform -translate-x-1/2',
    'top-left': 'top-4 left-4',
  };

  return (
    <AnimatePresence>
      {notification.show && (
        <motion.div
          initial={{ opacity: 0, y: -50, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -50, scale: 0.9 }}
          className={cn('fixed z-50', positionClasses[position], className)}
        >
          <div
            // An ink toast with a cobalt shadow; the icon is sun on ink, and the role and words carry
            // the type.
            className={cn(
              floatingStyles({ tone: 'ink' }),
              'max-w-sm px-4 py-3 [&_svg]:text-primary'
            )}
          >
            <div className="flex items-center gap-2">
              {notification.type === 'success' && (
                <CheckCircle2 aria-hidden="true" className="w-5 h-5" />
              )}
              {notification.type === 'error' && (
                <AlertTriangle aria-hidden="true" className="w-5 h-5" />
              )}
              {notification.type === 'info' && <Info aria-hidden="true" className="w-5 h-5" />}
              {/* The live region holds only the words, so Dismiss is not read out with them. */}
              <span
                role={notification.type === 'error' ? 'alert' : 'status'}
                aria-live={notification.type === 'error' ? 'assertive' : 'polite'}
                aria-atomic="true"
                className="min-w-0 break-words text-sm font-medium"
              >
                {notification.message}
              </span>
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss"
                className={buttonStyles({
                  variant: 'ghost',
                  // The ghost hover fill is stone, so the sun icon turns ink to stay legible on it.
                  className: '-my-2 -mr-2 ml-auto shrink-0 hover:[&_svg]:text-primary-foreground',
                })}
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
