export function countTotalPairs(itemCount: number): number {
  if (!Number.isInteger(itemCount) || itemCount < 0) {
    throw new RangeError("itemCount must be a non-negative integer");
  }
  if (itemCount < 2) {
    return 0;
  }
  return (itemCount * (itemCount - 1)) / 2;
}
