// カード学習の「出題範囲」と「出題」の前回の選択を、この端末に覚えておく。
// 表示の好みなので Firestore には置かず、アカウントごとに localStorage へ保存する
// (講師が生徒の単語帳を見るときや、別のアカウントに切り替えたときに混ざらないよう uid ごとに分ける)。
import type { Folder } from './types';

export const KINDS = ['auto', 'review', 'weak', 'new'] as const;
export type Kind = (typeof KINDS)[number];
export interface StudyPrefs {
  scope: string; // 'all' | 'none' | フォルダの id
  kind: Kind;
  autoSpeak: boolean; // 新しいカードが出たら発音を自動で1回再生する
}
export const DEFAULT_PREFS: StudyPrefs = { scope: 'all', kind: 'auto', autoSpeak: true };

const key = (uid: string | null) => `tangocho-study-prefs:${uid ?? 'local'}`;

// 保存した値を読む。壊れた値・知らない値は既定に戻す
export function loadPrefs(uid: string | null, storage: Pick<Storage, 'getItem'> = localStorage): StudyPrefs {
  try {
    const v = JSON.parse(storage.getItem(key(uid)) ?? 'null') as Partial<StudyPrefs> | null;
    return {
      scope: typeof v?.scope === 'string' && v.scope.length > 0 && v.scope.length <= 200 ? v.scope : DEFAULT_PREFS.scope,
      kind: KINDS.includes(v?.kind as Kind) ? (v!.kind as Kind) : DEFAULT_PREFS.kind,
      autoSpeak: typeof v?.autoSpeak === 'boolean' ? v.autoSpeak : DEFAULT_PREFS.autoSpeak,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(uid: string | null, prefs: StudyPrefs, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(key(uid), JSON.stringify(prefs));
  } catch {
    // 保存できない環境(プライベートブラウズなど)では覚えないだけ
  }
}

// 実際に使う出題範囲: 保存したフォルダが無くなっていたら「すべて」に戻す
export function effectiveScope(scope: string, folders: Folder[]): string {
  if (scope === 'all' || scope === 'none') return scope;
  return folders.some((f) => f.id === scope) ? scope : 'all';
}
