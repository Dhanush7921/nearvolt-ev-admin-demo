// Applies the saved theme before first paint (avoids a flash). CEO demo only.
(function () { try { var p = localStorage.getItem('nv-ceo-theme') || 'system'; var d = p === 'dark' || (p === 'system' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.dataset.theme = d ? 'dark' : 'light'; } catch (e) {} })();
