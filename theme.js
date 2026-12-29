// Runs before the first paint, so a forced theme, the text size and the accent color don't change visibly. The board keeps these copies up to date.
document.documentElement.dataset.theme = localStorage.getItem('theme') ?? 'system';
document.documentElement.dataset.text = localStorage.getItem('textSize') ?? 'medium';
for (const [name, value] of Object.entries(JSON.parse(localStorage.getItem('accent') ?? '{}'))) document.documentElement.style.setProperty(name, value);
