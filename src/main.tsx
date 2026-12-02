// Browser entry point loaded by index.html. Imports global styles from index.css, mounts App into
// #root and wraps it in React StrictMode for development checks.

import { StrictMode } from 'react' // Enable React’s additional development checks.
import { createRoot } from 'react-dom/client' // Use the browser renderer to mount React.
import './index.css' // Load design tokens and global defaults.
import App from './App.tsx' // Bring in the application shell being mounted or tested.


// ============================================================
// SECTION: APPLICATION INITIALIZATION
// Purpose: Vite loads this module from the HTML entry. React owns the contents of #root after the
// first render.
// ============================================================

createRoot(document.getElementById('root')!).render( // Mount React into the HTML entry point's root element.
  <StrictMode>
    <App />
  </StrictMode>,
)
