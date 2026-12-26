import {useEffect, useMemo, useState} from 'react';
import {Dialog} from '@astryxdesign/core/Dialog';
import {DialogFrame} from './DialogFrame';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Button} from '@astryxdesign/core/Button';
import {Banner} from '@astryxdesign/core/Banner';
import {Badge} from '@astryxdesign/core/Badge';
import {FileInput} from '@astryxdesign/core/FileInput';
import {Icon} from '@astryxdesign/core/Icon';
import {Selector} from '@astryxdesign/core/Selector';
import {Switch} from '@astryxdesign/core/Switch';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {List, ListItem} from '@astryxdesign/core/List';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Table, pixel, proportional, useTableSelection, useTableSelectionState} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {useToast} from '@astryxdesign/core/Toast';
import {CheckCircleIcon, ExclamationTriangleIcon, MinusCircleIcon, XCircleIcon} from '@heroicons/react/24/outline';
import {useStore} from '../state/store';
import {formatDate} from '../lib/dates';
import {formatMoney} from '../lib/format';
import {suggestCategory} from '../lib/categorize';
import type {Transaction} from '../lib/types';
import {readStatement, StatementError, type RowStatus, type Statement, type StatementCheck} from '../lib/statement';
import {loadPdfjs} from '../lib/statement/loadPdfjs';
import {markDuplicates, type Dup} from '../lib/statement/dedupe';
import {reviewImport} from '../lib/statement/continuity';

const DUP_LABEL: Record<Dup, string> = {exact: 'Already imported', similar: 'Already entered', nearby: 'Entered, other date', transfer: 'Entered as transfer'};

interface PreviewRow extends Record<string, unknown> {
  rowId: string;
  date: string;
  desc: string;
  raw: string;
  ref: string;
  type: 'income' | 'expense';
  amount: number;
  status: RowStatus;
  note?: string;
  category: string;
  key: string;
  dup?: Dup;
}

const STATUS: Record<RowStatus, {label: string; variant: 'success' | 'warning' | 'error' | 'neutral'}> = {
  ok: {label: 'Checked', variant: 'success'},
  fixed: {label: 'Corrected', variant: 'warning'},
  derived: {label: 'Check amount', variant: 'warning'},
  mismatch: {label: "Doesn't add up", variant: 'error'},
  unverified: {label: 'Not checked', variant: 'neutral'},
};

const CHECK_ICON = {pass: CheckCircleIcon, warn: ExclamationTriangleIcon, fail: XCircleIcon, na: MinusCircleIcon} as const;

const r2 = (n: number) => Math.round(n * 100) / 100;

function Checks({list}: {list: StatementCheck[]}) {
  return (
    <VStack gap={1.5}>
      {list.map(c => (
        <HStack key={c.id} gap={2} vAlign="start">
          <Icon icon={CHECK_ICON[c.status]} size="sm" />
          <VStack gap={0.5}>
            <Text weight="medium">{c.label}</Text>
            {c.detail ? (
              <Text type="supporting" color="secondary">
                {c.detail}
              </Text>
            ) : null}
          </VStack>
        </HStack>
      ))}
    </VStack>
  );
}

export function StatementImportDialog({isOpen, onClose}: {isOpen: boolean; onClose: () => void}) {
  const {transactions, accounts, categories, balances, defaultAccountId, importMany, saveAccount} = useStore();
  const showToast = useToast();
  const isPhone = useMediaQuery('(max-width: 720px)');

  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [wrongPassword, setWrongPassword] = useState(false);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [accountId, setAccountId] = useState<string>('');
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const [setOpening, setSetOpening] = useState(false);

  const openAccounts = useMemo(() => accounts.filter(a => !a.isArchived), [accounts]);

  useEffect(() => {
    if (!isOpen) return;
    setFile(null);
    setBytes(null);
    setPassword('');
    setNeedsPassword(false);
    setWrongPassword(false);
    setStatement(null);
    setError(null);
    setBusy(false);
    setKeys(new Set());
  }, [isOpen]);

  const run = async (data: ArrayBuffer, pw?: string) => {
    setBusy(true);
    setError(null);
    try {
      const st = await readStatement(await loadPdfjs(), data, pw);
      setStatement(st);
      setNeedsPassword(false);
      setWrongPassword(false);
      // Pick the account that looks like this bank, else the default one
      const lower = (s: string) => s.toLowerCase();
      const bankWord = lower(st.bank).split(' ')[0];
      const guess =
        openAccounts.find(a => st.accountEnding && a.name.includes(st.accountEnding)) ??
        openAccounts.find(a => lower(a.name).includes(bankWord) && (a.kind === 'bank' || a.kind === 'savings') && !/card|credit/i.test(a.name)) ??
        openAccounts.find(a => (a.kind === 'bank' || a.kind === 'savings') && !/card|credit/i.test(a.name) && a.id === defaultAccountId) ??
        openAccounts.find(a => a.id === defaultAccountId) ??
        openAccounts[0];
      setAccountId(guess?.id != null ? String(guess.id) : '');
    } catch (e) {
      if (e instanceof StatementError && (e.code === 'password' || e.code === 'bad-password')) {
        setNeedsPassword(true);
        setWrongPassword(e.code === 'bad-password');
      } else {
        console.error(e);
        setError(e instanceof StatementError ? e.message : 'This file could not be read as a bank statement.');
      }
    } finally {
      setBusy(false);
    }
  };

  const onPick = async (picked: File | File[] | null) => {
    const f = Array.isArray(picked) ? (picked[0] ?? null) : picked;
    setFile(f);
    setStatement(null);
    setError(null);
    setNeedsPassword(false);
    setPassword('');
    if (!f) {
      setBytes(null);
      return;
    }
    const data = await f.arrayBuffer();
    setBytes(data);
    await run(data);
  };

  const acct = openAccounts.find(a => String(a.id) === accountId);
  const acctId = acct?.id;

  // Rows as they would be saved, each marked if it is already in the app
  const preview: PreviewRow[] = useMemo(() => {
    if (!statement) return [];
    const dups = markDuplicates(statement.rows, transactions, acctId);
    return statement.rows.map((r, i) => {
      const dup = dups[i];
      const category = suggestCategory(r.desc, r.type, transactions, categories) ?? 'Other';
      return {rowId: String(i), date: r.date, desc: r.desc, raw: r.raw, ref: r.ref, type: r.type, amount: r.amount, status: r.status, note: r.note, category, key: r.key, dup};
    });
  }, [statement, transactions, categories, acctId]);

  // Wrong account, missing stretch of days, or rows that overlap earlier imports without matching them
  const notes = useMemo(
    () =>
      statement
        ? reviewImport({rows: statement.rows, dups: preview.map(r => r.dup), opening: statement.opening, closing: statement.closing, accountEnding: statement.accountEnding, existing: transactions, accounts, account: acct, formatDate})
        : [],
    [statement, preview, transactions, accounts, acct],
  );

  // New file or another account: tick everything that is not already there
  useEffect(() => {
    setKeys(new Set(preview.filter(r => !r.dup).map(r => r.rowId)));
    setSetOpening(!!acct && !transactions.some(t => t.accountId === acct.id || t.toAccountId === acct.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statement, accountId]);

  const {selectionConfig} = useTableSelectionState({data: preview, idKey: 'rowId', selectedKeys: keys, setSelectedKeys: setKeys});
  const selectionPlugin = useTableSelection({...selectionConfig, getRowLabel: (r: PreviewRow) => r.desc});

  const chosen = preview.filter(r => keys.has(r.rowId));
  const dupCount = preview.filter(r => r.dup).length;
  const reviewCount = preview.filter(r => r.status === 'mismatch' || r.status === 'derived' || r.status === 'fixed').length;

  const confirm = async () => {
    if (!statement || acctId == null || chosen.length === 0) return;
    setBusy(true);
    try {
      const list: Transaction[] = chosen.map(r => ({
        type: r.type,
        amount: r.amount,
        desc: r.desc,
        category: r.category,
        date: r.date,
        accountId: acctId,
        recurring: 'none',
        notes: `${r.raw}${r.ref ? ` · Ref ${r.ref}` : ''}`.slice(0, 400),
        importKey: r.key,
      }));
      await importMany(list);
      // Remember which bank account this one is, and optionally fix its opening balance so the balance matches the bank
      let next = acct;
      if (acct && statement.accountEnding && !acct.statementEnding) next = {...next!, statementEnding: statement.accountEnding};
      if (setOpening && acct && statement.closing !== undefined) {
        const existingNet = (balances.get(acctId) ?? acct.openingBalance) - acct.openingBalance;
        const importedNet = list.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
        next = {...next!, openingBalance: r2(statement.closing - existingNet - importedNet)};
      }
      if (acct && next !== acct) await saveAccount(next!);
      showToast({body: `Imported ${list.length} transactions from ${statement.bank}`, uniqueID: 'statement-import'});
      onClose();
    } catch (e) {
      console.error(e);
      setError('Import failed. Nothing was added.');
    } finally {
      setBusy(false);
    }
  };

  const columns: TableColumn<PreviewRow>[] = [
    {
      key: 'desc',
      header: 'Transaction',
      width: proportional(2, {minWidth: 220}),
      renderCell: r => (
        <VStack gap={0.5}>
          <Text weight="semibold" maxLines={1}>
            {r.desc}
          </Text>
          <Text type="supporting" color="secondary" maxLines={r.note ? 3 : 1}>
            {r.note ?? r.raw}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      width: pixel(110),
      renderCell: r => (
        <Text color="secondary" hasTabularNumbers>
          {formatDate(r.date)}
        </Text>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      width: pixel(120),
      renderCell: r => (
        <Text color="secondary" maxLines={1}>
          {r.category}
        </Text>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      width: pixel(130),
      align: 'end',
      renderCell: r => <Badge label={`${r.type === 'income' ? '+' : '-'}${formatMoney(r.amount)}`} variant={r.type === 'income' ? 'success' : 'error'} />,
    },
    {
      key: 'status',
      header: 'Check',
      width: pixel(130),
      renderCell: r =>
        r.dup ? <Badge label={DUP_LABEL[r.dup]} variant="neutral" /> : <Badge label={STATUS[r.status].label} variant={STATUS[r.status].variant} />,
    },
  ];

  const verdictBanner = statement ? (
    statement.verdict === 'verified' ? (
      <Banner status="success" title="Every transaction checks out" description="Each amount matches the running balance, and the totals match the statement's own summary." />
    ) : statement.verdict === 'partial' ? (
      <Banner status="warning" title="Mostly checked" description="Nothing failed, but some rows could not be fully checked or were corrected. Look at the flagged rows before importing." />
    ) : (
      <Banner status="error" title="Some rows don't add up" description="The running balance disagrees with part of this statement, so a transaction may be missing or misread. Review the flagged rows." />
    )
  ) : null;

  return (
    <Dialog isOpen={isOpen} onOpenChange={open => !open && onClose()} width={920} purpose="form">
      <DialogFrame
        title="Import bank statement"
        subtitle="Read a PDF statement on this device. The file is never uploaded."
        onClose={onClose}
        footer={
          <>
            <Button label="Cancel" variant="ghost" onClick={onClose} />
            {needsPassword ? (
              <Button label="Unlock" variant="primary" isDisabled={!password || !bytes} isLoading={busy} onClick={() => bytes && run(bytes, password)} />
            ) : (
              <Button label={chosen.length ? `Import ${chosen.length} transaction${chosen.length === 1 ? '' : 's'}` : 'Import'} variant="primary" isDisabled={!statement || chosen.length === 0 || acctId == null} isLoading={busy && !!statement} onClick={confirm} />
            )}
          </>
        }>
        <VStack gap={4}>
          <FileInput label="Statement (PDF)" mode="dropzone" accept=".pdf,application/pdf" value={file} onChange={onPick} isLoading={busy && !statement && !needsPassword} />
          {error ? <Banner status="error" title="Couldn't read this file" description={error} /> : null}
          {needsPassword ? (
            <VStack gap={2}>
              <Banner status="info" title="This PDF is password protected" description="HDFC usually protects statements with your Customer ID. The password is only used here and is not saved." />
              <TextInput label="PDF password" type="password" value={password} onChange={setPassword} onEnter={() => bytes && password && run(bytes, password)} hasAutoFocus status={wrongPassword ? {type: 'error', message: 'That password is not correct.'} : undefined} />
            </VStack>
          ) : null}
          {statement ? (
            <VStack gap={4}>
              <Text type="supporting" color="secondary">
                {statement.bank}
                {statement.accountEnding ? ` · account ending ${statement.accountEnding}` : ''}
                {statement.from && statement.to ? ` · ${formatDate(statement.from)} to ${formatDate(statement.to)}` : ''} · {statement.rows.length} transactions · {formatMoney(statement.totalCredits)} in, {formatMoney(statement.totalDebits)} out
              </Text>
              {verdictBanner}
              {statement.warnings.map(w => (
                <Banner key={w} status="warning" title={w} />
              ))}
              <Checks list={statement.checks} />
              {notes.map(n => (
                <Banner key={n.title} status="warning" title={n.title} description={n.detail} />
              ))}
              <Selector
                label="Add to account"
                options={openAccounts.map(a => ({value: String(a.id), label: a.name}))}
                value={accountId || undefined}
                onChange={v => setAccountId(v ?? '')}
                width="100%"
              />
              {dupCount > 0 ? (
                <Text type="supporting" color="secondary">
                  {dupCount} row{dupCount === 1 ? ' is' : 's are'} already in this account and left unticked. If one is a separate purchase, tick it back.
                </Text>
              ) : null}
              {reviewCount > 0 ? (
                <Text type="supporting" color="secondary">
                  {reviewCount} row{reviewCount === 1 ? ' needs' : 's need'} a look. Untick any you don't trust; you can edit the rest after importing.
                </Text>
              ) : null}
              {isPhone ? (
                <List hasDividers>
                  {preview.map(r => (
                    <ListItem
                      key={r.rowId}
                      label={r.desc}
                      description={
                        <Text type="supporting" color="secondary" maxLines={2}>
                          {formatDate(r.date)} · {r.category}
                          {r.dup ? ` · ${DUP_LABEL[r.dup].toLowerCase()}` : r.status === 'ok' ? '' : ` · ${r.note ?? STATUS[r.status].label.toLowerCase()}`}
                        </Text>
                      }
                      startContent={
                        <CheckboxInput
                          label={`Include ${r.desc}`}
                          isLabelHidden
                          value={keys.has(r.rowId)}
                          onChange={on =>
                            setKeys(prev => {
                              const next = new Set(prev);
                              if (on) next.add(r.rowId);
                              else next.delete(r.rowId);
                              return next;
                            })
                          }
                        />
                      }
                      endContent={<Badge label={`${r.type === 'income' ? '+' : '-'}${formatMoney(r.amount)}`} variant={r.type === 'income' ? 'success' : 'error'} />}
                    />
                  ))}
                </List>
              ) : (
                <Table<PreviewRow> data={preview} columns={columns} idKey="rowId" hasHover dividers="rows" density="compact" plugins={{selection: selectionPlugin}} />
              )}
              {statement.closing !== undefined && acct ? (
                <Switch
                  label="Make this account's balance match the statement"
                  description={`Sets the opening balance so ${acct.name} shows ${formatMoney(statement.closing)}, the statement's closing balance.`}
                  value={setOpening}
                  onChange={setSetOpening}
                />
              ) : null}
            </VStack>
          ) : null}
          <Text type="supporting" color="secondary">
            Nothing is saved until you press Import.
          </Text>
        </VStack>
      </DialogFrame>
    </Dialog>
  );
}
