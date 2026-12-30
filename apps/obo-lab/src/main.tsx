import '@fontsource-variable/public-sans';
import '@fontsource-variable/jetbrains-mono';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.DEV) {
  // handy for poking at the simulator from the devtools console
  Promise.all([import('./store'), import('./sim/engine'), import('@react-three/fiber')]).then(([store, engine, fiber]) => {
    // `step(n)` renders n frames by hand, e.g. while the tab is in the background
    const step = (n = 60) => {
      let t = performance.now();
      for (let i = 0; i < n; i++) fiber.advance((t += 16.7), true);
    };
    Object.assign(window, {obo: {store: store.useStore, actions: store.actions, engine, step}});
  });
}
