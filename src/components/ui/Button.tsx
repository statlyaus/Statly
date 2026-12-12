'use client';

import type { ButtonHTMLAttributes, AnchorHTMLAttributes, ReactNode, MouseEvent } from 'react';
import Link from 'next/link';
import { buttonStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/utils';

interface CommonProps {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  loading?: boolean;
  loadingText?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

type ButtonAsButton = CommonProps & ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };

type ButtonAsLink = CommonProps & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

type ButtonProps = ButtonAsButton | ButtonAsLink;

const VARIANT_STYLE = {
  primary: 'primary',
  secondary: 'outline',
  danger: 'danger',
  ghost: 'ghost',
} as const;

function isLink(props: ButtonProps): props is ButtonAsLink {
  return 'href' in props && typeof (props as ButtonAsLink).href === 'string';
}

function getButtonClasses(props: ButtonProps): string {
  return cn(
    buttonStyles({
      variant: VARIANT_STYLE[props.variant ?? 'primary'],
      size: props.size ?? 'md',
    }),
    props.fullWidth && 'w-full',
    props.className
  );
}

function ButtonContent({
  loading,
  loadingText,
  leftIcon,
  rightIcon,
  children,
}: Pick<CommonProps, 'loading' | 'loadingText' | 'leftIcon' | 'rightIcon'> & {
  children: ReactNode;
}) {
  return (
    <>
      {loading && <Spinner size="sm" inherit className="-ml-1 mr-2" />}

      {!loading && leftIcon && (
        <span className="mr-2" aria-hidden="true">
          {leftIcon}
        </span>
      )}

      <span>{loading ? loadingText || 'Loading...' : children}</span>

      {!loading && rightIcon && (
        <span className="ml-2" aria-hidden="true">
          {rightIcon}
        </span>
      )}
    </>
  );
}

function LinkButton({
  props,
  classes,
  loading,
  children,
}: {
  props: ButtonAsLink;
  classes: string;
  loading: boolean;
  children: ReactNode;
}) {
  const {
    variant: _variant,
    size: _size,
    disabled,
    loading: _loading,
    loadingText: _loadingText,
    leftIcon: _leftIcon,
    rightIcon: _rightIcon,
    fullWidth: _fullWidth,
    className: _className,
    children: _children,
    href,
    onClick,
    tabIndex,
    role,
    ...rest
  } = props;
  const isDisabled = Boolean(disabled || loading);
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (isDisabled) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    onClick?.(event);
  };

  return (
    <Link
      {...rest}
      href={href}
      className={classes}
      aria-disabled={isDisabled}
      onClick={handleClick}
      tabIndex={isDisabled ? -1 : tabIndex}
      role={role ?? 'button'}
    >
      {children}
    </Link>
  );
}

function NativeButton({
  props,
  classes,
  loading,
  children,
}: {
  props: ButtonAsButton;
  classes: string;
  loading: boolean;
  children: ReactNode;
}) {
  const {
    variant: _variant,
    size: _size,
    disabled,
    loading: _loading,
    loadingText: _loadingText,
    leftIcon: _leftIcon,
    rightIcon: _rightIcon,
    fullWidth: _fullWidth,
    className: _className,
    children: _children,
    type,
    ...rest
  } = props;
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      {...rest}
      type={type ?? 'button'}
      className={classes}
      disabled={isDisabled}
      aria-disabled={isDisabled}
    >
      {children}
    </button>
  );
}

export default function Button(props: ButtonProps) {
  const loading = props.loading ?? false;
  const classes = getButtonClasses(props);

  const content = (
    <ButtonContent
      loading={loading}
      loadingText={props.loadingText}
      leftIcon={props.leftIcon}
      rightIcon={props.rightIcon}
    >
      {props.children}
    </ButtonContent>
  );

  if (isLink(props)) {
    return (
      <LinkButton props={props} classes={classes} loading={loading}>
        {content}
      </LinkButton>
    );
  }

  return (
    <NativeButton props={props} classes={classes} loading={loading}>
      {content}
    </NativeButton>
  );
}
