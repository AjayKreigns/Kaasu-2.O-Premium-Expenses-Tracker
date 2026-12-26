import {getMeta, setMeta, type DataSnapshot} from './db';
import {makeBackup} from './backup';

/** Minimal typing for the File System Access API (Chrome / Edge). */
interface PermissionedHandle {
  queryPermission(d: {mode: 'readwrite'}): Promise<PermissionState>;
  requestPermission(d: {mode: 'readwrite'}): Promise<PermissionState>;
}
interface FileWriter {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}
interface DirHandle extends PermissionedHandle {
  name: string;
  getFileHandle(name: string, o: {create: boolean}): Promise<{createWritable(): Promise<FileWriter>}>;
}

const HANDLE_KEY = 'autobackup-dir';
const LAST_KEY = 'kaasu_autobackup_last';
export const BACKUP_FILE = 'kaasu-backup.json';

export const isAutoBackupSupported = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

export type AutoBackupState =
  | {status: 'off'}
  | {status: 'on'; folder: string; last: string | null}
  | {status: 'needs-permission'; folder: string; last: string | null};

export async function getAutoBackupState(): Promise<AutoBackupState> {
  if (!isAutoBackupSupported()) return {status: 'off'};
  const handle = await getMeta<DirHandle>(HANDLE_KEY);
  if (!handle) return {status: 'off'};
  const last = localStorage.getItem(LAST_KEY);
  const perm = await handle.queryPermission({mode: 'readwrite'});
  return perm === 'granted' ? {status: 'on', folder: handle.name, last} : {status: 'needs-permission', folder: handle.name, last};
}

/** Must be called from a click: opens the folder picker. */
export async function chooseBackupFolder(): Promise<void> {
  const picker = (window as unknown as {showDirectoryPicker: (o: {mode: 'readwrite'}) => Promise<DirHandle>}).showDirectoryPicker;
  const handle = await picker.call(window, {mode: 'readwrite'});
  await setMeta(HANDLE_KEY, handle);
}

/** Must be called from a click: asks the browser to allow writing to the saved folder again. */
export async function reconnectBackupFolder(): Promise<boolean> {
  const handle = await getMeta<DirHandle>(HANDLE_KEY);
  if (!handle) return false;
  return (await handle.requestPermission({mode: 'readwrite'})) === 'granted';
}

export async function disconnectBackupFolder(): Promise<void> {
  await setMeta(HANDLE_KEY, undefined);
  localStorage.removeItem(LAST_KEY);
}

export async function writeAutoBackup(data: DataSnapshot): Promise<boolean> {
  if (!isAutoBackupSupported()) return false;
  const handle = await getMeta<DirHandle>(HANDLE_KEY);
  if (!handle || (await handle.queryPermission({mode: 'readwrite'})) !== 'granted') return false;
  const file = await handle.getFileHandle(BACKUP_FILE, {create: true});
  const w = await file.createWritable();
  await w.write(JSON.stringify(makeBackup(data), null, 1));
  await w.close();
  localStorage.setItem(LAST_KEY, new Date().toISOString());
  window.dispatchEvent(new Event('kaasu:autobackup'));
  return true;
}
