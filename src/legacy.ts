// 旧アプリ「専用単語帳」の Firestore (トップレベルの vocab / folders コレクション) からの取り込み。
// 旧 Firestore は認証なしで読めるため、REST API で読み取るだけで済む(旧データには書き込まない)。
import { wordId, type Folder, type Word } from './types';

// 旧アプリのデータ形式(v4。v1 の meaning / learned にも対応する)
export interface LegacySense {
  partOfSpeech: string;
  meaning: string;
}
export interface LegacyVocab {
  id: string;
  term: string;
  senses?: LegacySense[];
  meaning?: string; // v1
  learned?: boolean; // v1
  example?: string;
  exampleTranslation?: string;
  note?: string;
  level?: number; // 0〜3
  folderId?: string | null;
  createdAt?: number;
  updatedAt?: number;
}
export interface LegacyFolder {
  id: string;
  name: string;
  createdAt?: number;
}

// ---------- Firestore REST の値を普通の JS の値に変換する ----------
type RestValue = Record<string, unknown>;
function fromRest(v: RestValue): unknown {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return Date.parse(String(v.timestampValue));
  if ('arrayValue' in v) return ((v.arrayValue as { values?: RestValue[] }).values ?? []).map(fromRest);
  if ('mapValue' in v) return fromRestFields((v.mapValue as { fields?: Record<string, RestValue> }).fields ?? {});
  return undefined;
}
function fromRestFields(fields: Record<string, RestValue>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fromRest(v)]));
}

// コレクションの全ドキュメントを読む(ページ送りあり)
async function listCollection(projectId: string, col: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  let token = '';
  do {
    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${col}?pageSize=300` +
      (token ? `&pageToken=${encodeURIComponent(token)}` : '');
    const res = await fetch(url);
    if (res.status === 403 || res.status === 401) throw new Error('旧単語帳のデータを読む権限が無い(旧 Firestore のルールが閉じられている可能性がある)');
    if (res.status === 404) throw new Error('プロジェクトが見つからない。プロジェクト ID を確認する');
    if (!res.ok) throw new Error(`旧単語帳のデータを読めなかった (HTTP ${res.status})`);
    const body = (await res.json()) as { documents?: { name: string; fields?: Record<string, RestValue> }[]; nextPageToken?: string };
    for (const d of body.documents ?? []) out.push({ id: d.name.split('/').pop(), ...fromRestFields(d.fields ?? {}) });
    token = body.nextPageToken ?? '';
  } while (token);
  return out;
}

export async function fetchLegacy(projectId: string): Promise<{ vocab: LegacyVocab[]; folders: LegacyFolder[] }> {
  const [vocab, folders] = await Promise.all([listCollection(projectId, 'vocab'), listCollection(projectId, 'folders')]);
  return { vocab: vocab as unknown as LegacyVocab[], folders: folders as unknown as LegacyFolder[] };
}

// ---------- 新しい形式への変換 ----------
// 品詞は EJDict と同じ略記で意味の頭に付ける(熟語・その他は付けない)
const POS: Record<string, string> = {
  名詞: '《名》', 代名詞: '《代》', 動詞: '《動》', 助動詞: '《助動》', 形容詞: '《形》', 副詞: '《副》',
  前置詞: '《前》', 接続詞: '《接》', 冠詞: '《冠》', 数詞: '《数》', 間投詞: '《間》',
};
// 旧レベル 0〜3 → 新レベル 0〜7
export const LEVEL_MAP = [0, 1, 3, 5];

export type Lookup = (word: string) => Promise<{ ipa: string; kana: string } | null>;

export interface ImportPlan {
  folders: Folder[]; // 作るフォルダ(既にあるものは除く)
  words: Word[]; // 取り込む単語(既に登録済みのものは除く)
  skipped: string[]; // 既に登録済みのため飛ばす単語
  invalid: number; // 単語が空などで取り込めないもの
}

export async function planImport(
  legacy: { vocab: LegacyVocab[]; folders: LegacyFolder[] },
  existingWordIds: Set<string>,
  existingFolderIds: Set<string>,
  lookup: Lookup,
  now = Date.now(),
): Promise<ImportPlan> {
  const folderIds = new Set(legacy.folders.map((f) => f.id));
  const folders: Folder[] = legacy.folders
    .filter((f) => f.name && !existingFolderIds.has(f.id))
    .map((f) => ({ id: f.id, name: String(f.name).trim().slice(0, 30), createdAt: f.createdAt ?? now }));
  const words: Word[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  let invalid = 0;
  for (const v of legacy.vocab) {
    const term = String(v.term ?? '').trim();
    if (!term) {
      invalid++;
      continue;
    }
    const id = wordId(term);
    if (existingWordIds.has(id) || seen.has(id)) {
      skipped.push(term);
      continue;
    }
    seen.add(id);
    const senses: LegacySense[] = v.senses?.length ? v.senses : v.meaning ? [{ partOfSpeech: 'その他', meaning: v.meaning }] : [];
    const meanings = senses.map((s) => (POS[s.partOfSpeech] ?? '') + String(s.meaning ?? '').trim()).filter((m) => m && !/^《.*》$/.test(m));
    if (meanings.length === 0) {
      invalid++;
      continue;
    }
    const oldLevel = Math.max(0, Math.min(3, Math.round(v.level ?? (v.learned ? 3 : 0))));
    const level = LEVEL_MAP[oldLevel];
    const dict = await lookup(term);
    const example = (v.example ?? '').trim();
    words.push({
      id,
      word: term,
      meanings,
      ipa: dict?.ipa ?? '',
      kana: dict?.kana ?? '',
      example,
      exampleJa: (v.exampleTranslation ?? '').trim(),
      ...(example ? { exampleSource: 'manual' as const } : {}),
      createdAt: v.createdAt ?? now,
      correct: 0,
      wrong: 0,
      lastStudiedAt: level > 0 ? (v.updatedAt ?? now) : 0,
      level,
      dueAt: level > 0 ? now : 0, // 学習済みの単語はすぐ復習対象にする(忘却による減点は無し)
      folderId: v.folderId && folderIds.has(v.folderId) ? v.folderId : null,
      addedBy: 'teacher', // 旧アプリは先生が登録する方式だった
    });
  }
  return { folders, words, skipped, invalid };
}
