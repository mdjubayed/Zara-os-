document.getElementById('orbBtn').addEventListener('click', () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]?.id) return;
    chrome.tabs.sendMessage(tabs[0].id, { type: 'TOGGLE_FLOATING_ORB' }, () => {
      document.getElementById('status').textContent = 'Toggled Over-Display Orb on active tab.';
    });
  });
});

document.getElementById('ytBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'YOUTUBE_TOGGLE' }, (res) => {
    document.getElementById('status').textContent = res?.ok ? `YouTube: ${res.result}` : (res?.error || 'No YouTube tab');
  });
});

document.getElementById('tabsBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'GET_TABS' }, (res) => {
    const count = res?.tabs?.length || 0;
    document.getElementById('status').textContent = `${count} open browser tabs connected.`;
  });
});
