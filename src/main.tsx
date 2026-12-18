import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { applySettings } from './settings';

applySettings();
// WebKitGTK (Linux) renders blur filters slowly; use plain fades there.
if (/Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)) document.documentElement.classList.add('no-blur');

createRoot(document.getElementById('root')!).render(<App />);

if (import.meta.env.DEV) {
  // exposed for debugging and scripted testing in the browser console
  Promise.all([
    import('./engine/doc'), import('./engine/selection'), import('./engine/tools'), import('./store'),
    import('./engine/adjust'), import('./engine/projects'), import('./engine/rust'), import('./engine/transform'), import('./engine/face'), import('./ai/tools'), import('./ai/chat'),
  ]).then(([doc, selection, tools, store, adjust, projects, rust, transform, face, aiTools, aiChat]) => {
    (window as unknown as Record<string, unknown>).__westedit = { ...doc, sel: selection, tools, store, adjust, projects, rust, transform, face, aiTools, aiChat };
  });
}
