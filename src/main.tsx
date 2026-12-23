import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 作り直す前の辞書・例文のキャッシュを消す(新しい辞書は別の名前のキャッシュに保存される)
if ('caches' in window) {
  for (const old of ['dict', 'examples', 'dict-v2', 'examples-v2']) void caches.delete(old).catch(() => {});
}
