import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { MiniOrbOverlay } from './components/MiniOrbOverlay.tsx';
import './index.css';

const params = new URLSearchParams(window.location.search);
const isMiniOrbMode = params.get('mode') === 'mini-orb';

createRoot(document.getElementById('root')!).render(isMiniOrbMode ? <MiniOrbOverlay /> : <App />);
