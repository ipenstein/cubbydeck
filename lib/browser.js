/** The code is the same for all browsers, store/build-firefox.mjs only changes the manifest and some texts. */
export const isFirefox = chrome.runtime.getURL('').startsWith('moz-extension:');

/** "macOS", "Linux" or "Windows". Firefox only knows the old way to ask. */
export const platform = navigator.userAgentData?.platform
  ?? (/Mac/.test(navigator.platform) ? 'macOS' : /Linux/.test(navigator.platform) ? 'Linux' : 'Windows');

/** Shows a notification. Firefox knows no buttons in it and rejects options it doesn't know, a click works everywhere. */
export function showNotification(id, { buttons, silent, requireInteraction, ...options }) {
  const more = isFirefox ? {} : { silent, requireInteraction, ...(buttons && { buttons }) };
  return chrome.notifications.create(id, { type: 'basic', iconUrl: 'icons/128.png', ...options, ...more });
}
