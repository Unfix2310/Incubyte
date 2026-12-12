(() => {
  if (typeof CSS === 'undefined' || typeof CSS.registerProperty !== 'function') {
    const el = document.getElementById('browser-notice');
    if (el) {
      el.hidden = false;
    }
  }
})();
