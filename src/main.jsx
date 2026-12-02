import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { queryClientInstance } from '@/lib/query-client'
import { setChangeHandler } from '@/lib/offline/store'
import { registerServiceWorker } from '@/lib/offline/serviceWorker'

// When the herd copy on the phone changes in the background (queued changes reached the
// server, or the server answered after the phone already had), refresh what is on screen.
let refreshTimer = null;
setChangeHandler(() => {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    queryClientInstance.invalidateQueries();
  }, 250);
});

registerServiceWorker();

// Temporary (performance work): removed in the next build.
window.__ranchSource = () => import('@/lib/__srcdump.js');

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
