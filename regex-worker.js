// Runs a regular expression apart from the page, which can stop it when it takes too long.
const MAX = 500;

onmessage = ({ data: { pattern, flags, text } }) => {
  try {
    const regex = new RegExp(pattern, flags);
    const matches = [];
    if (regex.global) {
      for (const m of text.matchAll(regex)) {
        matches.push(m);
        if (matches.length === MAX) break;
      }
    } else {
      const m = regex.exec(text);
      if (m) matches.push(m);
    }
    postMessage({ matches: matches.map((m) => ({ index: m.index, text: m[0], groups: m.slice(1), names: m.groups ? { ...m.groups } : null })) });
  } catch (error) {
    postMessage({ error: error.message.replace(/^Invalid regular expression: /, '') });
  }
};
