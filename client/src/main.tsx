import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-600.css';

import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Intentionally render without React StrictMode double-effect invocation
// so opening a document preview emits exactly one 'view' audit event.
createRoot(document.getElementById('root')!).render(<App />);
