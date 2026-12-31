import {useCallback, useEffect, useState, useSyncExternalStore, type ReactNode} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {FileInput} from '@astryxdesign/core/FileInput';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {RowMenu} from '../components/RowMenu';
import {Selector} from '@astryxdesign/core/Selector';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Switch} from '@astryxdesign/core/Switch';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useImperativeAlertDialog} from '@astryxdesign/core/AlertDialog';
import {useToast} from '@astryxdesign/core/Toast';
import {ArrowDownTrayIcon, ArrowUpTrayIcon, FolderOpenIcon, LockClosedIcon, PlusIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {CategoryDialog} from '../components/CategoryDialog';
import {useStore} from '../state/store';
import {useUI} from '../state/ui';
import {CURRENCIES} from '../lib/settings';
import type {FlowType} from '../lib/types';
import {
  WrongPasswordError,
  backupFileName,
  decryptBackup,
  downloadText,
  encryptBackup,
  isEncrypted,
  makeBackup,
  validateBackup,
  type BackupFile,
  type EncryptedBackup,
} from '../lib/backup';
import {
  chooseBackupFolder,
  disconnectBackupFolder,
  getAutoBackupState,
  isAutoBackupSupported,
  reconnectBackupFolder,
  writeAutoBackup,
  type AutoBackupState,
} from '../lib/autobackup';
import {clearPin, hasPin, setPin, verifyPin} from '../lib/pin';
import {canInstall, isInstalled, onInstallChange, promptInstall} from '../lib/pwa';
import {formatDate} from '../lib/dates';

function Section({title, description, children}: {title: string; description: string; children: ReactNode}) {
  return (
    <Card>
      <VStack gap={4}>
        <VStack gap={0.5}>
          <Heading level={3} accessibilityLevel={2}>
            {title}
          </Heading>
          <Text type="supporting" color="secondary">
            {description}
          </Text>
        </VStack>
        {children}
      </VStack>
    </Card>
  );
}

/* ---------------- Categories ---------------- */

function CategoriesSection() {
  const {categories, removeCategory} = useStore();
  const confirm = useImperativeAlertDialog();
  const showToast = useToast();
  const [kind, setKind] = useState<FlowType>('expense');
  const [dialog, setDialog] = useState<{open: boolean; edit?: {kind: FlowType; name: string}}>({open: false});
  const list = categories.filter(c => c.kind === kind);

  return (
    <Section title="Categories" description="Add your own, rename them, change icons. Renaming updates every transaction that uses it.">
      <HStack hAlign="between" vAlign="center" wrap="wrap" gap={2}>
        <SegmentedControl label="Category type" value={kind} onChange={v => setKind(v as FlowType)}>
          <SegmentedControlItem value="expense" label="Expense" />
          <SegmentedControlItem value="income" label="Income" />
        </SegmentedControl>
        <Button label="New category" variant="secondary" size="sm" icon={<Icon icon={PlusIcon} />} onClick={() => setDialog({open: true})} />
      </HStack>
      <List hasDividers density="compact">
        {list.map(c => (
          <ListItem
            key={c.key}
            label={`${c.icon}  ${c.name}`}
            endContent={
              <RowMenu
                size="sm"
                label={`Actions for ${c.name}`}
                items={[
                  {label: 'Edit', onClick: () => setDialog({open: true, edit: {kind: c.kind, name: c.name}})},
                  ...(c.name !== 'Other'
                    ? [
                        {
                          label: 'Delete',
                          variant: 'destructive' as const,
                          onClick: () =>
                            confirm.show({
                              title: `Delete "${c.name}"?`,
                              description: 'Its transactions move to "Other". Any budget for it is removed.',
                              actionLabel: 'Delete',
                              onAction: async () => {
                                confirm.hide();
                                await removeCategory(c.kind, c.name);
                                showToast({body: 'Category deleted', uniqueID: 'category-deleted'});
                              },
                            }),
                        },
                      ]
                    : []),
                ]}
              />
            }
          />
        ))}
      </List>
      <CategoryDialog isOpen={dialog.open} edit={dialog.edit} defaultKind={kind} onClose={() => setDialog({open: false})} />
      {confirm.element}
    </Section>
  );
}

/* ---------------- Security ---------------- */

function SecuritySection() {
  const {settings, updateSettings} = useStore();
  const {lockNow} = useUI();
  const showToast = useToast();
  const [enabled, setEnabled] = useState(hasPin);
  const [mode, setMode] = useState<'idle' | 'set' | 'remove'>('idle');
  const [current, setCurrent] = useState('');
  const [pin, setPinValue] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | undefined>();
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 8);

  const reset = () => {
    setMode('idle');
    setCurrent('');
    setPinValue('');
    setAgain('');
    setError(undefined);
  };

  const save = async () => {
    if (enabled && !(await verifyPin(current))) return setError('Your current PIN is not right');
    if (pin.length < 4) return setError('Use at least 4 digits');
    if (pin !== again) return setError('The two PINs do not match');
    await setPin(pin);
    setEnabled(true);
    showToast({body: 'PIN saved', uniqueID: 'pin-saved'});
    reset();
  };

  const remove = async () => {
    if (!(await verifyPin(current))) return setError('That PIN is not right');
    clearPin();
    setEnabled(false);
    showToast({body: 'PIN removed', uniqueID: 'pin-removed'});
    reset();
  };

  return (
    <Section title="App lock" description="Ask for a PIN when Kaasu opens and after a period of inactivity. The PIN keeps people at your keyboard out; it does not encrypt data stored in the browser.">
      {mode === 'idle' ? (
        <HStack gap={2} wrap="wrap">
          <Button label={enabled ? 'Change PIN' : 'Set a PIN'} variant="secondary" icon={<Icon icon={LockClosedIcon} />} onClick={() => setMode('set')} />
          {enabled ? <Button label="Lock now" variant="secondary" onClick={lockNow} /> : null}
          {enabled ? <Button label="Remove PIN" variant="ghost" onClick={() => setMode('remove')} /> : null}
        </HStack>
      ) : (
        <FormLayout>
          {enabled ? <TextInput label="Current PIN" type="password" inputMode="numeric" autoComplete="off" value={current} onChange={v => setCurrent(digits(v))} /> : null}
          {mode === 'set' ? (
            <>
              <TextInput label="New PIN" description="4 to 8 digits" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={v => setPinValue(digits(v))} />
              <TextInput label="Repeat new PIN" type="password" inputMode="numeric" autoComplete="new-password" value={again} onChange={v => setAgain(digits(v))} status={error ? {type: 'error', message: error} : undefined} />
            </>
          ) : error ? (
            <Banner status="error" title={error} />
          ) : null}
          <HStack gap={2}>
            <Button label={mode === 'set' ? 'Save PIN' : 'Remove PIN'} variant={mode === 'set' ? 'primary' : 'destructive'} onClick={mode === 'set' ? save : remove} />
            <Button label="Cancel" variant="ghost" onClick={reset} />
          </HStack>
        </FormLayout>
      )}
      {enabled ? (
        <Selector
          label="Lock after inactivity"
          value={String(settings.lockMinutes)}
          options={[
            {value: '0', label: 'Only when the app opens'},
            {value: '1', label: '1 minute'},
            {value: '5', label: '5 minutes'},
            {value: '15', label: '15 minutes'},
            {value: '30', label: '30 minutes'},
          ]}
          onChange={v => updateSettings({lockMinutes: Number(v ?? 5)})}
        />
      ) : null}
    </Section>
  );
}

/* ---------------- Backup & restore ---------------- */

function BackupSection() {
  const {snapshot, restoreBackup} = useStore();
  const confirm = useImperativeAlertDialog();
  const showToast = useToast();
  const [password, setPassword] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<BackupFile | EncryptedBackup | null>(null);
  const [restorePw, setRestorePw] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const backup = makeBackup(snapshot());
      if (password) downloadText(backupFileName(true), JSON.stringify(await encryptBackup(backup, password)));
      else downloadText(backupFileName(false), JSON.stringify(backup, null, 1));
      showToast({body: password ? 'Encrypted backup downloaded' : 'Backup downloaded', uniqueID: 'backup-done'});
    } catch (e) {
      console.error(e);
      showToast({body: 'Could not create the backup', type: 'error', uniqueID: 'backup-error'});
    } finally {
      setBusy(false);
    }
  };

  const pick = async (picked: File | File[] | null) => {
    const f = Array.isArray(picked) ? (picked[0] ?? null) : picked;
    setFile(f);
    setParsed(null);
    setError(undefined);
    setRestorePw('');
    if (!f) return;
    try {
      const json = JSON.parse(await f.text()) as unknown;
      if (isEncrypted(json)) setParsed(json);
      else setParsed(validateBackup(json));
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith('This is not') ? e.message : 'This file could not be read as a Kaasu backup.');
    }
  };

  const restore = async () => {
    if (!parsed) return;
    setBusy(true);
    setError(undefined);
    try {
      const backup = isEncrypted(parsed) ? validateBackup(await decryptBackup(parsed, restorePw)) : parsed;
      confirm.show({
        title: 'Replace everything with this backup?',
        description: `It holds ${backup.data.transactions.length} transactions, ${backup.data.accounts.length} accounts, ${backup.data.goals.length} goals, ${backup.data.bills.length} bills and ${backup.data.investments.length} investments${backup.exportedAt ? `, saved ${formatDate(backup.exportedAt.slice(0, 10))}` : ''}. Your current data will be overwritten.`,
        actionLabel: 'Restore',
        onAction: async () => {
          confirm.hide();
          await restoreBackup(backup);
          showToast({body: 'Backup restored', uniqueID: 'restore-done'});
          setFile(null);
          setParsed(null);
        },
      });
    } catch (e) {
      setError(e instanceof WrongPasswordError ? e.message : e instanceof Error ? e.message : 'Could not restore this backup');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Backup and restore" description="A backup holds every transaction, account, category, budget, goal and bill. Add a password to encrypt it.">
      <FormLayout>
        <TextInput label="Password (optional)" description="Encrypts the file with AES-256. There is no way to recover it if you forget the password." type="password" autoComplete="new-password" value={password} onChange={setPassword} isOptional />
      </FormLayout>
      <HStack>
        <Button label={password ? 'Download encrypted backup' : 'Download backup'} variant="secondary" icon={<Icon icon={ArrowDownTrayIcon} />} isLoading={busy && !parsed} onClick={download} />
      </HStack>

      <VStack gap={3}>
        <FileInput label="Restore from a backup file" mode="dropzone" accept=".json,application/json" value={file} onChange={pick} />
        {error ? <Banner status="error" title="Couldn't restore" description={error} /> : null}
        {parsed && isEncrypted(parsed) ? (
          <TextInput label="Backup password" type="password" autoComplete="off" value={restorePw} onChange={setRestorePw} />
        ) : null}
        {parsed ? (
          <HStack>
            <Button label="Restore this backup" variant="destructive" icon={<Icon icon={ArrowUpTrayIcon} />} isDisabled={isEncrypted(parsed) && !restorePw} isLoading={busy} onClick={restore} />
          </HStack>
        ) : null}
      </VStack>
      {confirm.element}
    </Section>
  );
}

/* ---------------- Auto-backup to a folder ---------------- */

function AutoBackupSection() {
  const {snapshot} = useStore();
  const showToast = useToast();
  const [state, setState] = useState<AutoBackupState>({status: 'off'});
  const supported = isAutoBackupSupported();

  const refresh = useCallback(() => {
    getAutoBackupState().then(setState).catch(() => setState({status: 'off'}));
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener('kaasu:autobackup', refresh);
    return () => window.removeEventListener('kaasu:autobackup', refresh);
  }, [refresh]);

  const choose = async () => {
    try {
      await chooseBackupFolder();
      await writeAutoBackup(snapshot());
      showToast({body: 'Auto-backup is on', uniqueID: 'autobackup-on'});
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        console.error(e);
        showToast({body: 'Could not use that folder', type: 'error', uniqueID: 'autobackup-error'});
      }
    }
    refresh();
  };

  const reconnect = async () => {
    if (await reconnectBackupFolder()) await writeAutoBackup(snapshot());
    refresh();
  };

  return (
    <Section
      title="Automatic backup and sync"
      description="Pick a folder and Kaasu saves a fresh backup file there after every change. Choose a folder that Google Drive, OneDrive, Dropbox or iCloud already syncs, and your data follows you to other devices.">
      {!supported ? (
        <Banner status="info" title="Not available in this browser" description="Automatic folder backup needs Chrome, Edge or another Chromium browser. Use the manual backup above." />
      ) : state.status === 'off' ? (
        <HStack>
          <Button label="Choose backup folder" variant="secondary" icon={<Icon icon={FolderOpenIcon} />} onClick={choose} />
        </HStack>
      ) : (
        <VStack gap={3}>
          <Text>
            Saving to <Text weight="semibold">{state.folder}</Text>
            {state.last ? ` · last saved ${new Date(state.last).toLocaleString()}` : ''}
          </Text>
          {state.status === 'needs-permission' ? (
            <Banner status="warning" title="Permission needed" description="Your browser asks you to allow access to the folder again after you reopen Kaasu." />
          ) : null}
          <HStack gap={2} wrap="wrap">
            {state.status === 'needs-permission' ? <Button label="Allow access" variant="primary" onClick={reconnect} /> : <Button label="Back up now" variant="secondary" onClick={async () => { await writeAutoBackup(snapshot()); refresh(); }} />}
            <Button label="Change folder" variant="ghost" onClick={choose} />
            <Button
              label="Turn off"
              variant="ghost"
              onClick={async () => {
                await disconnectBackupFolder();
                refresh();
              }}
            />
          </HStack>
        </VStack>
      )}
    </Section>
  );
}

/* ---------------- Reminders & install ---------------- */

function useInstallable() {
  return useSyncExternalStore(onInstallChange, canInstall, () => false);
}

function DeviceSection() {
  const {settings, updateSettings} = useStore();
  const showToast = useToast();
  const installable = useInstallable();
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>('Notification' in window ? Notification.permission : 'unsupported');

  return (
    <Section title="This device" description="Automatic capture, reminders and installing Kaasu as an app.">
      <VStack gap={4}>
        <Switch label="Watch the clipboard for bank messages" description="When you copy a bank or UPI SMS and come back to Kaasu, it offers to add it in one tap. Your browser asks for clipboard access the first time. Nothing leaves your device." value={settings.clipboardWatch} onChange={v => updateSettings({clipboardWatch: v})} labelPosition="start" labelSpacing="spread" />
        <Switch label="Bill reminders" description="A daily notification when a bill is overdue or due soon." value={settings.billReminders} onChange={v => updateSettings({billReminders: v})} labelPosition="start" labelSpacing="spread" />
        {perm === 'unsupported' ? (
          <Text type="supporting" color="secondary">
            This browser does not support notifications.
          </Text>
        ) : perm === 'granted' ? (
          <Text type="supporting" color="secondary">
            Notifications are allowed. Kaasu also nudges you after 8 PM if nothing is logged today.
          </Text>
        ) : perm === 'denied' ? (
          <Banner status="warning" title="Notifications are blocked" description="Allow them for this site in your browser settings to get reminders." />
        ) : (
          <HStack>
            <Button
              label="Allow notifications"
              variant="secondary"
              onClick={async () => {
                setPerm(await Notification.requestPermission());
              }}
            />
          </HStack>
        )}
        {isInstalled() ? (
          <Text type="supporting" color="secondary">
            Kaasu is running as an installed app.
          </Text>
        ) : installable ? (
          <HStack>
            <Button
              label="Install Kaasu"
              variant="secondary"
              onClick={async () => {
                if (await promptInstall()) showToast({body: 'Kaasu installed', uniqueID: 'pwa-installed'});
              }}
            />
          </HStack>
        ) : (
          <Text type="supporting" color="secondary">
            To install: use your browser's menu and choose Install app or Add to Home Screen. It then opens in its own window and works offline.
          </Text>
        )}
      </VStack>
    </Section>
  );
}

/* ---------------- Sample data ---------------- */

function SampleDataSection() {
  const {hasSample, loadSample, removeSample, transactions} = useStore();
  const confirm = useImperativeAlertDialog();
  const showToast = useToast();
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await fn();
      showToast({body: done, uniqueID: 'sample-done'});
    } catch (e) {
      console.error(e);
      showToast({body: 'Could not change the sample data', type: 'error', uniqueID: 'sample-error'});
    } finally {
      setBusy(false);
    }
  };

  const load = () =>
    confirm.show({
      title: 'Add sample data?',
      description: transactions.length
        ? 'This adds sample accounts, transactions, budgets, goals and bills next to your own data. You can remove the sample data again from this page.'
        : 'This fills every page with example accounts, six months of transactions, budgets, goals and bills. You can remove it again from this page.',
      actionLabel: 'Add sample data',
      onAction: async () => {
        confirm.hide();
        await run(loadSample, 'Sample data added');
      },
    });

  const remove = () =>
    confirm.show({
      title: 'Remove the sample data?',
      description: 'Deletes the sample accounts (with everything recorded on them), the transactions tagged "sample", and the sample goals, bills and budgets. Your own data is kept.',
      actionLabel: 'Remove sample data',
      onAction: async () => {
        confirm.hide();
        await run(removeSample, 'Sample data removed');
      },
    });

  return (
    <Section title="Sample data" description="Try every page with example data: six months of income, spending and transfers across six accounts, plus budgets, goals, bills, receipts, tags, notes and a foreign-currency entry.">
      <HStack>
        {hasSample ? (
          <Button label="Remove sample data" variant="destructive" isLoading={busy} onClick={remove} />
        ) : (
          <Button label="Add sample data" variant="secondary" icon={<Icon icon={PlusIcon} />} isLoading={busy} onClick={load} />
        )}
      </HStack>
      {confirm.element}
    </Section>
  );
}

/* ---------------- Page ---------------- */

export function Settings() {
  const {settings, updateSettings} = useStore();

  return (
    <PageFrame title="Settings" subtitle="Currency, categories, security and backups.">
      <Section title="Currency" description="All totals, budgets and charts are kept in this currency. Pick another currency on a single transaction to log foreign spending.">
        <FormLayout>
          <Selector
            label="Base currency"
            description="Changing it relabels your amounts; it does not convert them."
            value={settings.currency}
            options={CURRENCIES.map(c => ({value: c.code, label: c.label}))}
            onChange={v => v && updateSettings({currency: v})}
          />
        </FormLayout>
      </Section>
      <CategoriesSection />
      <SampleDataSection />
      <SecuritySection />
      <BackupSection />
      <AutoBackupSection />
      <DeviceSection />
    </PageFrame>
  );
}
