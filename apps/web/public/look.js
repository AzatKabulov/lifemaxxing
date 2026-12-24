// Runs before the first paint, so the page never flashes in another color. src/look/look.ts does the rest.
try {
  document.documentElement.dataset.color = JSON.parse(localStorage.getItem('look') ?? '{}').color ?? 'phthalo'
} catch {
  document.documentElement.dataset.color = 'phthalo'
}
