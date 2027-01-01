/* Search in titles and texts for the quick search. Ignores case and accents, all words must be found. */

/** Text for comparing. Every character keeps its position, so hits can be marked in the original. */
export const fold = (text) => text.replace(/[^]/gu, (char) => {
  const plain = char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return plain.length === char.length ? plain : char;
});

export const wordsOf = (query) => fold(query.normalize('NFC')).split(/\s+/).filter(Boolean);

const isInWord = (char) => char !== undefined && /[\p{L}\p{N}]/u.test(char);
/** 0 at the very start, 1 at the start of a word, 2 inside a word, null if it isn't there. */
function rank(text, word) {
  let best = null;
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    if (i === 0) return 0;
    if (!isInWord(text[i - 1])) best = 1;
    best ??= 2;
  }
  return best;
}

/** How well an item fits, lower is better, null if a word is missing. The title counts more than the text. */
export function score(title, text, words) {
  let sum = 0;
  const [foldedTitle, foldedText] = [fold(title), fold(text)];
  for (const word of words) {
    const inTitle = rank(foldedTitle, word);
    const inText = inTitle === null ? rank(foldedText, word) : null;
    if (inTitle === null && inText === null) return null;
    sum += inTitle ?? 3 + Math.min(inText, 1) + (inText === 2 ? 1 : 0);
  }
  return sum / words.length;
}

/** The best of the items: [{ title, text, ... }] with their score. Those with a time "at" are in its order if they fit equally well. */
export function best(items, words, count) {
  return items
    .map((item) => ({ ...item, score: score(item.title, item.text, words) }))
    .filter((item) => item.score !== null)
    .sort((a, b) => a.score - b.score || (a.at ?? 0) - (b.at ?? 0) || a.title.length - b.title.length)
    .slice(0, count);
}

/** Splits a text into [{ text, hit }] at the words. */
export function marked(text, words) {
  const folded = fold(text);
  const hits = Array(text.length).fill(false);
  for (const word of words) {
    for (let i = folded.indexOf(word); i >= 0; i = folded.indexOf(word, i + word.length)) hits.fill(true, i, i + word.length);
  }
  const parts = [];
  for (let i = 0; i < text.length; i += 1) {
    if (parts.length && parts.at(-1).hit === hits[i]) parts.at(-1).text += text[i];
    else parts.push({ text: text[i], hit: hits[i] });
  }
  return parts;
}

/** The line of a text with the most words: { line, text }, shortened around the first of them. */
export function excerpt(text, words, length = 90) {
  const lines = text.split('\n');
  const counts = lines.map((line) => { const folded = fold(line); return words.filter((w) => folded.includes(w)).length; });
  let line = counts.indexOf(Math.max(...counts));
  if (!counts[line]) line = Math.max(0, lines.findIndex((x) => x.trim()));
  const found = lines[line].replace(/^\s*(#{1,6}\s+|>\s*|([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?)/, '').trim();
  const folded = fold(found);
  const first = Math.min(...words.map((w) => folded.indexOf(w)).filter((i) => i >= 0));
  const from = Number.isFinite(first) && first > length / 2 ? found.lastIndexOf(' ', first - 20) + 1 : 0;
  const cut = found.slice(from, from + length);
  return { line, text: `${from ? '… ' : ''}${cut}${from + length < found.length ? ' …' : ''}` };
}
