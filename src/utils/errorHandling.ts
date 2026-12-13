/**
 * Utility functions for handling common error scenarios
 */

/**
 * Checks if an error is related to network connectivity issues
 * @param error - The error to check
 * @returns true if the error indicates a connectivity problem
 */
export function isConnectivityError(error: Error): boolean {
  const message = error.message;
  return (
    message.includes('Failed to fetch') ||
    message.includes('Load failed') ||
    message.includes('NetworkError') ||
    message.includes('fetch failed')
  );
}

/**
 * Returns a standard error message for connectivity issues
 * @returns A user-friendly error message for connectivity problems
 */
export function getConnectivityErrorMessage(): string {
  return 'Unable to connect to the server. Please check your connection and try again.';
}
