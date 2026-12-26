// Runs before the first paint, so a forced theme doesn't flash. The board keeps this copy up to date.
document.documentElement.dataset.theme = localStorage.getItem('theme') ?? 'system';
