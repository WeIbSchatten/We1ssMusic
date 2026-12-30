// In a test run the page reports its errors and what it drew to the program's log.
(() => {
  const tell = (text) => window.__TAURI_INTERNALS__.invoke('trace', { text: String(text).slice(0, 2000) }).catch(() => undefined);
  addEventListener('error', (e) => tell(`error: ${e.message ?? ''} ${e.target?.src ?? e.target?.href ?? ''}`), true);
  addEventListener('unhandledrejection', (e) => tell(`rejection: ${e.reason?.stack ?? e.reason}`));
  addEventListener('securitypolicyviolation', (e) => tell(`csp: ${e.violatedDirective} ${e.blockedURI}`));
  setInterval(() => tell(`drawn ${document.querySelectorAll('#root [role]').length} ${document.title}`), 3000);
})();
