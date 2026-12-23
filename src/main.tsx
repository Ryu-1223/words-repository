import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 熟語を足す前の辞書・例文のキャッシュを消す(新しい辞書は別の名前のキャッシュに保存される)
if ('caches' in window) {
  for (const old of ['dict', 'examples']) void caches.delete(old).catch(() => {});
}
