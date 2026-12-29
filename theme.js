// Runs before the first paint, so a forced theme and the accent color don't flash. The board keeps these copies up to date.
document.documentElement.dataset.theme = localStorage.getItem('theme') ?? 'system';
for (const [name, value] of Object.entries(JSON.parse(localStorage.getItem('accent') ?? '{}'))) document.documentElement.style.setProperty(name, value);
