/** Orders are always listed newest first. Nothing here comes from the request. */
export function orderSortColumn(): string {
  return 'created_at';
}
