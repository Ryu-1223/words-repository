// ブラウザ内蔵の読み上げ機能(Web Speech API)で英語を読み上げる
export function speak(text: string): void {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel(); // 連打したときに前の読み上げを止める
  const u = new SpeechSynthesisUtterance(speechText(text));
  u.lang = 'en-US';
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
}

export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

// 熟語の読み上げ用に表記を整える
// 「take A for B」「not only A but also B」の A・B は語ではなく空欄なので、読まずに少し間を置く。
// 「~」「...」も同様。one's / oneself はそのまま読む
export function speechText(text: string): string {
  return text
    .replace(/(^|\s)[AB](?=\s|$)/g, '$1, ')
    .replace(/~|～|…|\.\.\./g, ', ')
    .replace(/\s*(,\s*)+/g, ', ')
    .replace(/^\s*,\s*|\s*,\s*$/g, '')
    .trim();
}
