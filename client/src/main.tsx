import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import './ui/theme.css';

// No StrictMode: its double effect run would open and close the socket on every load in dev.
createRoot(document.getElementById('root')!).render(<App />);
