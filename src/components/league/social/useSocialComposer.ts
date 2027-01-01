'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';

import { isImeComposing } from '@/lib/imeComposing';

import {
  clearSocialComposerDraft,
  createSocialComposerAttemptKey,
  getSocialComposerDraftKey,
  readSocialComposerDraft,
  writeSocialComposerDraft,
  type SocialComposerDraftScope,
} from './socialComposerDraft';

type SubmissionState = 'idle' | 'submitting' | 'failed';

const COMPOSER_MAX_HEIGHT_PX = 96;

interface UseSocialComposerOptions {
  maxLength: number;
  onSubmit: (value: string, idempotencyKey: string) => Promise<void> | void;
  onDismissError?: () => void;
  submitOnEnter: boolean;
  disabled: boolean;
  pending: boolean;
  error?: string | null;
  initialValue: string;
  compact: boolean;
  draftScope?: SocialComposerDraftScope;
  /** `onSubmit` only takes the message; the conversation shows and announces how sending goes. */
  queued: boolean;
}

export function useSocialComposer({
  maxLength,
  onSubmit,
  onDismissError,
  submitOnEnter,
  disabled,
  pending,
  error,
  initialValue,
  compact,
  draftScope,
  queued,
}: UseSocialComposerOptions) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const submittingRef = useRef(false);
  const skipNextPersistRef = useRef(false);
  const [value, setValue] = useState(initialValue);
  const [attemptKey, setAttemptKey] = useState<string | undefined>();
  const [submissionState, setSubmissionState] = useState<SubmissionState>('idle');
  const [localError, setLocalError] = useState<string | null>(null);
  const [externalErrorDismissed, setExternalErrorDismissed] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const [finePointer, setFinePointer] = useState(true);

  const draftKey = draftScope ? getSocialComposerDraftKey(draftScope) : null;
  const trimmedValue = value.trim();
  const isSubmitting = submissionState === 'submitting' || pending;
  const visibleError = localError ?? (!externalErrorDismissed ? error : null);
  const hasFailure = submissionState === 'failed' || Boolean(visibleError);
  const canSubmit =
    !disabled && online && !isSubmitting && trimmedValue.length > 0 && value.length <= maxLength;

  useEffect(() => {
    if (!draftKey || typeof window === 'undefined') return;
    const restored = readSocialComposerDraft(window.localStorage, draftKey);
    skipNextPersistRef.current = true;
    setValue(restored?.value ?? initialValue);
    setAttemptKey(restored?.attemptKey);
    setSubmissionState(restored?.attemptKey ? 'failed' : 'idle');
    setLocalError(
      restored?.attemptKey
        ? 'Message delivery was not confirmed. Retry to reconcile this message.'
        : null
    );
    setExternalErrorDismissed(false);
  }, [draftKey, initialValue]);

  useEffect(() => {
    if (!draftKey || typeof window === 'undefined') return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    writeSocialComposerDraft(window.localStorage, draftKey, { value, attemptKey });
  }, [attemptKey, draftKey, value]);

  useEffect(() => {
    const markOnline = () => {
      setOnline(true);
      setAnnouncement('Connection restored. Your draft is ready to send.');
    };
    const markOffline = () => {
      setOnline(false);
      setAnnouncement('You are offline. Your message draft has been preserved.');
    };
    window.addEventListener('online', markOnline);
    window.addEventListener('offline', markOffline);
    return () => {
      window.removeEventListener('online', markOnline);
      window.removeEventListener('offline', markOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const pointerQuery = window.matchMedia('(pointer: fine)');
    const updatePointer = () => setFinePointer(pointerQuery.matches);
    updatePointer();
    pointerQuery.addEventListener?.('change', updatePointer);
    return () => pointerQuery.removeEventListener?.('change', updatePointer);
  }, []);

  useEffect(() => {
    if (error) setExternalErrorDismissed(false);
  }, [error]);

  useLayoutEffect(() => {
    if (!compact || !inputRef.current) return;
    const input = inputRef.current;
    input.style.height = '0px';
    input.style.height = `${Math.min(input.scrollHeight, COMPOSER_MAX_HEIGHT_PX)}px`;
  }, [compact, value]);

  function persistAttempt(nextAttemptKey: string): void {
    if (!draftKey || typeof window === 'undefined') return;
    writeSocialComposerDraft(window.localStorage, draftKey, {
      value,
      attemptKey: nextAttemptKey,
    });
  }

  async function submit(): Promise<void> {
    if (!canSubmit || submittingRef.current) return;
    const nextAttemptKey = attemptKey ?? createSocialComposerAttemptKey('chat');
    if (queued) {
      // Cleared before it is handed over: that can move the box to another draft, such as the plain
      // one behind a discussion, which must not be cleared with it.
      setValue('');
      setAttemptKey(undefined);
      setSubmissionState('idle');
      setLocalError(null);
      if (draftKey) clearSocialComposerDraft(window.localStorage, draftKey);
      void onSubmit(trimmedValue, nextAttemptKey);
      window.requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }
    submittingRef.current = true;
    setAttemptKey(nextAttemptKey);
    setSubmissionState('submitting');
    setLocalError(null);
    setExternalErrorDismissed(false);
    setAnnouncement('Sending message.');
    persistAttempt(nextAttemptKey);

    try {
      await onSubmit(trimmedValue, nextAttemptKey);
      setValue('');
      setAttemptKey(undefined);
      setSubmissionState('idle');
      setAnnouncement('Message sent.');
      if (draftKey && typeof window !== 'undefined') {
        clearSocialComposerDraft(window.localStorage, draftKey);
      }
      window.requestAnimationFrame(() => inputRef.current?.focus());
    } catch (submissionError) {
      const message =
        submissionError instanceof Error ? submissionError.message : 'Message could not be sent.';
      setSubmissionState('failed');
      setLocalError(message);
      setAnnouncement(`${message} Your message was preserved.`);
      persistAttempt(nextAttemptKey);
    } finally {
      submittingRef.current = false;
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void submit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (
      !submitOnEnter ||
      !finePointer ||
      event.key !== 'Enter' ||
      event.shiftKey ||
      isImeComposing(event)
    ) {
      return;
    }

    event.preventDefault();
    void submit();
  }

  function handleValueChange(nextValue: string): void {
    setValue(nextValue.slice(0, maxLength));
    if (attemptKey || hasFailure) {
      setAttemptKey(undefined);
      setSubmissionState('idle');
      setLocalError(null);
      setExternalErrorDismissed(false);
      onDismissError?.();
    }
  }

  function dismissError(): void {
    setLocalError(null);
    setExternalErrorDismissed(true);
    onDismissError?.();
    inputRef.current?.focus();
  }

  return {
    inputRef,
    value,
    announcement,
    online,
    finePointer,
    isSubmitting,
    visibleError,
    hasFailure,
    canSubmit,
    handleSubmit,
    handleKeyDown,
    handleValueChange,
    dismissError,
  };
}
