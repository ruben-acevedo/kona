// shows the current page's site (uses chrome.tabs, like a real extension)
chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => {
  try { document.getElementById('site').textContent = `On ${new URL(t.url).hostname}`; } catch {}
});
