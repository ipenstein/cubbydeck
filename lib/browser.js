/** The code is the same for all browsers, store/build-firefox.mjs only changes the manifest and some texts. */
export const isFirefox = chrome.runtime.getURL('').startsWith('moz-extension:');

/** "macOS", "Linux" or "Windows". Firefox only knows the old way to ask. */
export const platform = navigator.userAgentData?.platform
  ?? (/Mac/.test(navigator.platform) ? 'macOS' : /Linux/.test(navigator.platform) ? 'Linux' : 'Windows');
