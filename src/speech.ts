// ブラウザ内蔵の読み上げ機能(Web Speech API)で英語を読み上げる
export function speak(text: string): void {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel(); // 連打したときに前の読み上げを止める
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
}

export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
