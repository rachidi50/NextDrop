import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/inter';
import '@fontsource-variable/readex-pro';
import './styles/index.css';
import './i18n';
import { MotionConfig } from 'framer-motion';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App';
import { startApp } from './lib/app';
import { useApp } from './lib/store';

startApp();

void useApp.getState().loadConfig();
void useApp.getState().loadMe();
const root = document.getElementById('root')!, app = <MotionConfig reducedMotion="user"><BrowserRouter><App /></BrowserRouter></MotionConfig>;
// Prerendered pages are hydrated only when the visitor's language matches the HTML they received.
if (root.firstElementChild && root.dataset.lang === document.documentElement.lang) hydrateRoot(root, app);
else { root.replaceChildren(); createRoot(root).render(app); }
