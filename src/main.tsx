import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { applySettings } from './settings';

applySettings();

createRoot(document.getElementById('root')!).render(<App />);

if (import.meta.env.DEV) {
  // exposed for debugging and scripted testing in the browser console
  Promise.all([
    import('./engine/doc'), import('./engine/selection'), import('./engine/tools'), import('./store'),
    import('./engine/adjust'), import('./engine/projects'), import('./engine/rust'), import('./engine/transform'), import('./engine/face'),
  ]).then(([doc, selection, tools, store, adjust, projects, rust, transform, face]) => {
    (window as unknown as Record<string, unknown>).__westedit = { ...doc, sel: selection, tools, store, adjust, projects, rust, transform, face };
  });
}
