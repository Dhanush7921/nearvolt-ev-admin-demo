// Runs before the first paint, so the page never flashes in the wrong theme.
(() => { let p = 'system'; try { p = localStorage.getItem('nv-admin-theme') || p; } catch { /* private window */ } document.documentElement.dataset.theme = p === 'dark' || (p === 'system' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; })();
