/** Equal parts in whole rupees; the first takes what is left over. Same rule as server/src/utils/installments.js. */
export function splitInstallments(total, count) {
  const part = Math.floor(total / count);
  return Array.from({ length: count }, (_, i) => (i ? part : Math.round((total - part * (count - 1)) * 100) / 100));
}
