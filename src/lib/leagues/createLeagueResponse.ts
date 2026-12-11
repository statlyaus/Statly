export function normalizeCreateLeagueResponse(response: unknown): { id: string } {
  if (
    response &&
    typeof response === 'object' &&
    'success' in response &&
    (response as { success?: boolean }).success === true &&
    'data' in response &&
    (response as { data?: { id?: unknown } }).data &&
    typeof (response as { data: { id?: unknown } }).data.id === 'string'
  ) {
    return { id: (response as { data: { id: string } }).data.id };
  }

  if (
    response &&
    typeof response === 'object' &&
    'id' in response &&
    typeof (response as { id?: unknown }).id === 'string'
  ) {
    return { id: (response as { id: string }).id };
  }

  throw new Error('League creation response did not include a league id');
}
