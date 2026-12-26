'use client';

import React from 'react';
import type { ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

import { alertStyles, buttonStyles } from './controlStyles';

type AlertType = 'success' | 'error' | 'warning' | 'info';

// Each type is a ground from alertStyles (style guide, "Alerts"); a warning is a deadline on sun.
const ALERT_TONES: Record<
  AlertType,
  {
    icon: React.ComponentType<{ className?: string }>;
    tone: 'success' | 'error' | 'deadline' | 'info';
    iconClasses: string;
  }
> = {
  success: { icon: CheckCircle2, tone: 'success', iconClasses: 'text-success' },
  error: { icon: XCircle, tone: 'error', iconClasses: 'text-destructive-text' },
  warning: { icon: AlertTriangle, tone: 'deadline', iconClasses: 'text-foreground' },
  info: { icon: Info, tone: 'info', iconClasses: 'text-foreground' },
};

interface AlertProps {
  type: AlertType;
  title?: string;
  children?: ReactNode;
  dismissible?: boolean;
  onDismiss?: () => void;
  className?: string;
  actions?: ReactNode;
  autoHideDuration?: number;
  /** Set by AlertContainer: a queued alert floats, so it takes the floating cut and hard . */
  floating?: boolean;
}

export default function Alert({
  type,
  title,
  children,
  dismissible = false,
  onDismiss,
  className = '',
  actions,
  autoHideDuration,
  floating = false,
}: AlertProps) {
  const [isVisible, setIsVisible] = React.useState(true);

  const handleDismiss = React.useCallback(() => {
    setIsVisible(false);
    onDismiss?.();
  }, [onDismiss]);

  React.useEffect(() => {
    if (autoHideDuration && autoHideDuration > 0) {
      const timer = setTimeout(() => {
        handleDismiss();
      }, autoHideDuration);

      return () => clearTimeout(timer);
    }
  }, [autoHideDuration, handleDismiss]);

  const tone = ALERT_TONES[type];
  const Icon = tone.icon;

  if (!isVisible) return null;

  return (
    <div
      className={`animate-in fade-in-0 relative flex items-start gap-3 p-4 text-sm ${alertStyles({ tone: tone.tone })} ${
        floating ? 'rounded-cut-float shadow-hard' : ''
      } ${className}`}
      role={type === 'error' ? 'alert' : 'status'}
      aria-live={type === 'error' ? undefined : 'polite'}
    >
      <div className="flex-shrink-0">
        <Icon aria-hidden="true" className={`w-5 h-5 ${tone.iconClasses}`} />
      </div>

      <div className="flex-1 min-w-0">
        {title && <h3 className="text-sm font-semibold mb-1">{title}</h3>}

        {children && <div className="text-sm">{children}</div>}

        {actions && <div className="mt-4">{actions}</div>}
      </div>

      {dismissible && (
        <div className="flex-shrink-0">
          <button
            type="button"
            onClick={handleDismiss}
            className={buttonStyles({ variant: 'ghost', size: 'xs' })}
            aria-label="Dismiss alert"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

interface AlertOptions {
  dismissible?: boolean;
  autoHideDuration?: number;
}

interface QueuedAlert extends AlertOptions {
  id: string;
  type: AlertType;
  title?: string;
  message?: string;
}

// Holds the alerts an AlertContainer shows, with one helper per type.
export function useAlert() {
  const [alerts, setAlerts] = React.useState<QueuedAlert[]>([]);

  const addAlert = React.useCallback((alert: Omit<QueuedAlert, 'id'>) => {
    const id = Math.random().toString(36).slice(2, 11);
    setAlerts((prev) => [...prev, { ...alert, id }]);
    return id;
  }, []);

  const removeAlert = React.useCallback((id: string) => {
    setAlerts((prev) => prev.filter((alert) => alert.id !== id));
  }, []);

  const success = React.useCallback(
    (title: string, message?: string, options?: AlertOptions) =>
      addAlert({
        type: 'success',
        title,
        message,
        dismissible: true,
        autoHideDuration: 5000,
        ...options,
      }),
    [addAlert]
  );

  const error = React.useCallback(
    (title: string, message?: string, options?: AlertOptions) =>
      addAlert({ type: 'error', title, message, dismissible: true, ...options }),
    [addAlert]
  );

  const warning = React.useCallback(
    (title: string, message?: string, options?: AlertOptions) =>
      addAlert({
        type: 'warning',
        title,
        message,
        dismissible: true,
        autoHideDuration: 7000,
        ...options,
      }),
    [addAlert]
  );

  const info = React.useCallback(
    (title: string, message?: string, options?: AlertOptions) =>
      addAlert({
        type: 'info',
        title,
        message,
        dismissible: true,
        autoHideDuration: 5000,
        ...options,
      }),
    [addAlert]
  );

  return { alerts, removeAlert, success, error, warning, info };
}

interface AlertContainerProps {
  alerts: QueuedAlert[];
  onRemove: (id: string) => void;
}

// Stacks queued alerts in the top-right corner, clear of the links row and the header.
export function AlertContainer({ alerts, onRemove }: AlertContainerProps) {
  return (
    <div className="fixed top-28 right-4 z-50 w-full max-w-[min(24rem,calc(100vw-2rem))] space-y-2 print:hidden">
      {alerts.map((alert) => (
        <Alert
          key={alert.id}
          type={alert.type}
          title={alert.title}
          dismissible={alert.dismissible}
          autoHideDuration={alert.autoHideDuration}
          floating
          onDismiss={() => onRemove(alert.id)}
        >
          {alert.message}
        </Alert>
      ))}
    </div>
  );
}
