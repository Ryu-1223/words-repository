import { useEffect, useState } from 'react';
import { deleteFolder, folderNameError, newFolderId, saveFolder, watchFolders } from './store';
import type { Folder, Word } from './types';

// フォルダの絞り込み値: 'all' = すべて / 'none' = 未分類 / それ以外 = フォルダ ID
export type FolderFilter = 'all' | 'none' | string;

// フォルダ一覧を購読するフック
export function useFolders(uid: string | null): Folder[] {
  const [folders, setFolders] = useState<Folder[]>([]);
  useEffect(() => watchFolders(uid, setFolders), [uid]);
  return folders;
}

// 単語がフォルダの絞り込みに当てはまるか(存在しないフォルダを指す単語は未分類とみなす)
export function inFolder(w: Word, filter: FolderFilter, folders: Folder[]): boolean {
  if (filter === 'all') return true;
  const fid = w.folderId && folders.some((f) => f.id === w.folderId) ? w.folderId : null;
  return filter === 'none' ? fid === null : fid === filter;
}

// 絞り込み用のチップ列(すべて / 各フォルダ / 未分類)と件数
export function FolderChips({
  words,
  folders,
  value,
  onChange,
}: {
  words: Word[];
  folders: Folder[];
  value: FolderFilter;
  onChange: (v: FolderFilter) => void;
}) {
  const count = (f: FolderFilter) => words.filter((w) => inFolder(w, f, folders)).length;
  const items: [FolderFilter, string][] = [['all', 'すべて'], ...folders.map((f) => [f.id, f.name] as [string, string]), ['none', '未分類']];
  return (
    <div className="folder-chips">
      {items.map(([k, label]) => (
        <button key={k} className={value === k ? 'chip on' : 'chip'} onClick={() => onChange(k)}>
          {label} <small>{count(k)}</small>
        </button>
      ))}
    </div>
  );
}

// 単語のフォルダを選ぶセレクト。末尾の「新しいフォルダを作る」から、その場で作って選べる
const NEW = '__new__';
export function FolderSelect({
  uid,
  folders,
  value,
  onChange,
}: {
  uid: string | null;
  folders: Folder[];
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string | null>(null); // この画面で作ったフォルダの ID
  const [createdName, setCreatedName] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const create = () => {
    const e = folderNameError(name, folders);
    if (e) return setError(e);
    const id = newFolderId();
    void saveFolder(uid, { id, name: name.trim(), createdAt: Date.now() });
    setCreated(id);
    setCreatedName(name.trim());
    onChange(id); // 作ったフォルダをそのまま選ぶ
    setCreating(false);
    setName('');
    setError('');
  };

  if (creating) {
    return (
      <div className="folder-new">
        <div className="row">
          <input
            className="field"
            placeholder="新しいフォルダ名"
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && create()}
          />
          <button className="btn" onClick={create} disabled={!name.trim()}>
            作成
          </button>
          <button
            className="link"
            onClick={() => {
              setCreating(false);
              setError('');
            }}
          >
            やめる
          </button>
        </div>
        {error && <p className="warn-text small">{error}</p>}
      </div>
    );
  }
  return (
    <select
      className="field"
      value={value ?? ''}
      onChange={(e) => (e.target.value === NEW ? setCreating(true) : onChange(e.target.value || null))}
    >
      <option value="">未分類</option>
      {folders.map((f) => (
        <option key={f.id} value={f.id}>
          {f.name}
        </option>
      ))}
      {/* 作成直後でまだ一覧に届いていないフォルダも選択状態を保つ */}
      {value && value === created && !folders.some((f) => f.id === value) && <option value={value}>{createdName}</option>}
      <option value={NEW}>＋ 新しいフォルダを作る</option>
    </select>
  );
}

// フォルダの作成・名前変更・削除(削除しても単語は消えず未分類へ移る)
export function FolderManager({ uid, folders, words, onClose }: { uid: string | null; folders: Folder[]; words: Word[]; onClose: () => void }) {
  const [name, setName] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [error, setError] = useState('');

  const create = () => {
    const e = folderNameError(name, folders);
    if (e) return setError(e);
    void saveFolder(uid, { id: newFolderId(), name: name.trim(), createdAt: Date.now() });
    setName('');
    setError('');
  };
  const rename = (f: Folder) => {
    const e = folderNameError(editName, folders, f.id);
    if (e) return setError(e);
    void saveFolder(uid, { ...f, name: editName.trim() });
    setEditId(null);
    setError('');
  };

  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2 className="title">フォルダの管理</h2>
        <p className="muted small">フォルダを削除しても中の単語は消えず、未分類に移る。</p>
        <ul className="folder-manage">
          {folders.map((f) =>
            editId === f.id ? (
              <li key={f.id}>
                <input className="field grow" value={editName} autoFocus onChange={(e) => setEditName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && rename(f)} />
                <button className="btn" onClick={() => rename(f)}>
                  保存
                </button>
              </li>
            ) : (
              <li key={f.id}>
                <span className="grow">
                  {f.name} <small className="muted">{words.filter((w) => w.folderId === f.id).length} 語</small>
                </span>
                <button
                  className="link"
                  onClick={() => {
                    setEditId(f.id);
                    setEditName(f.name);
                    setError('');
                  }}
                >
                  名前変更
                </button>
                <button
                  className="link danger-text"
                  onClick={() => confirm(`フォルダ「${f.name}」を削除する？ 中の単語は未分類に移る。`) && void deleteFolder(uid, f.id, words)}
                >
                  削除
                </button>
              </li>
            ),
          )}
        </ul>
        <div className="row">
          <input className="field" placeholder="新しいフォルダ名" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
          <button className="btn" onClick={create} disabled={!name.trim()}>
            作成
          </button>
        </div>
        {error && <p className="warn-text small">{error}</p>}
        <div className="row end">
          <button className="btn primary" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
