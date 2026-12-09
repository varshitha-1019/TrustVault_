import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Intentionally render without React StrictMode double-effect invocation
// so opening a document preview emits exactly one 'view' audit event.
createRoot(document.getElementById('root')!).render(<App />);
