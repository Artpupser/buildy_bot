export function formatSize(value: number) {
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} МиБ`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} КиБ`;
  return `${value} Б`;
}
