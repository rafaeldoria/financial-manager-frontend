export const pageSizes = ['10', '25', '50', '100'];
export const defaultPageSize = '25';

/** The page size chosen in the address, or the default when it holds none of the offered ones. */
export function readPageSize(params) {
  const value = params.get('per_page');
  return pageSizes.includes(value) ? value : defaultPageSize;
}
