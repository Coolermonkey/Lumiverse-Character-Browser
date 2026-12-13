(async () => {
  const ready = await browser.runtime.sendMessage('card-pulls-guard-ready');
  if (ready?.version !== 1) return;
  if (document.readyState === 'loading') await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
  const marker = document.createElement('meta');
  marker.name = 'card-pulls-guard';
  marker.content = 'v1';
  document.documentElement.append(marker);
})();
