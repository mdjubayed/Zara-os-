// Zara OS Chrome/Edge Manifest V3 Service Worker
const BRIDGE_URL = 'http://127.0.0.1:3847';

async function syncTabsToBridge() {
  try {
    const tabs = await chrome.tabs.query({});
    const summary = tabs.slice(0, 12).map((t) => ({
      id: t.id,
      title: t.title,
      url: t.url,
      active: t.active,
    }));
    await fetch(`${BRIDGE_URL}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'browser_tabs_sync',
        content: JSON.stringify(summary),
      }),
    }).catch(() => {});
  } catch {
    // ignore background sync failures when local host is idle
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'GET_TABS') {
    chrome.tabs.query({}, (tabs) => {
      sendResponse({ ok: true, tabs: tabs.map((t) => ({ id: t.id, title: t.title, url: t.url, active: t.active })) });
    });
    return true;
  }

  if (msg?.type === 'OPEN_URL' && msg.url) {
    chrome.tabs.create({ url: msg.url }, (tab) => sendResponse({ ok: true, tabId: tab?.id }));
    return true;
  }

  if (msg?.type === 'YOUTUBE_TOGGLE') {
    chrome.tabs.query({ url: '*://*.youtube.com/*' }, (tabs) => {
      if (!tabs[0]?.id) {
        sendResponse({ ok: false, error: 'No YouTube tab found' });
        return;
      }
      chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        func: () => {
          const v = document.querySelector('video');
          if (!v) return 'No video';
          if (v.paused) { v.play(); return 'Playing'; }
          v.pause();
          return 'Paused';
        },
      }).then((res) => sendResponse({ ok: true, result: res?.[0]?.result }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
    });
    return true;
  }
});

chrome.tabs.onActivated.addListener(() => { void syncTabsToBridge(); });
