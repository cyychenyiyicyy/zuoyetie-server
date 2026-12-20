// Optional branding never blocks the board, even when the server is offline.
(() => {
  const root = new URL('.', document.currentScript.src);
  const image = new Image();
  const started = performance.now();
  image.onload = () => {
    if (performance.now() - started > 900) return;
    const cover = document.createElement('div');
    cover.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;background:white;color:#172820';
    image.style.cssText = 'width:100%;min-height:0;flex:1;object-fit:cover';
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:10px;padding:16px 0 calc(16px + env(safe-area-inset-bottom));font:bold 18px system-ui';
    for (const [asset, title] of [['logo','作业帖'],['author','HidaTerm']]) {
      const icon = new Image(36,36);
      icon.src = new URL(asset + '.png',root);
      icon.style.cssText = asset === 'author' ? 'border-radius:50%;margin-left:20px' : 'border-radius:9px';
      bar.append(icon, title);
    }
    cover.append(image,bar);
    cover.onclick = () => cover.remove();
    document.body.append(cover);
    setTimeout(() => cover.remove(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 220 : 1350);
  };
  image.src = new URL('api/v1/public/splash', root);
})();
