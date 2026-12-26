import {useEffect, useState} from 'react';
import {Dialog} from '@astryxdesign/core/Dialog';
import {DialogFrame} from './DialogFrame';
import {VStack} from '@astryxdesign/core/Layout';
import {Button} from '@astryxdesign/core/Button';
import {Banner} from '@astryxdesign/core/Banner';
import {FileInput} from '@astryxdesign/core/FileInput';
import {Text} from '@astryxdesign/core/Text';
import {useToast} from '@astryxdesign/core/Toast';
import {parseImportFile, type ParsedImport} from '../lib/csv';
import {useStore} from '../state/store';

export function ImportDialog({isOpen, onClose}: {isOpen: boolean; onClose: () => void}) {
  const {transactions, accounts, replaceAll} = useStore();
  const showToast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFile(null);
      setParsed(null);
      setError(null);
    }
  }, [isOpen]);

  // Validate as soon as a file is chosen; stored data is untouched until the user confirms
  const onPick = async (picked: File | File[] | null) => {
    const f = Array.isArray(picked) ? (picked[0] ?? null) : picked;
    setFile(f);
    setParsed(null);
    setError(null);
    if (!f) return;
    setBusy(true);
    try {
      setParsed(await parseImportFile(await f.arrayBuffer(), accounts));
    } catch (e) {
      console.error(e);
      setError('This file could not be read. Use a Kaasu backup (CSV or XLSX) with the columns ID, Type, Amount, Description, Category, Date.');
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!parsed) return;
    setBusy(true);
    try {
      await replaceAll(parsed.valid);
      showToast({body: `Imported ${parsed.valid.length} transactions`, uniqueID: 'import-ok'});
      onClose();
    } catch (e) {
      console.error(e);
      setError('Import failed. Your existing data was not changed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={open => !open && onClose()} width={500} purpose="form">
      <DialogFrame
        title="Import data"
        subtitle="Bring in a Kaasu CSV or XLSX export. For a full backup of accounts, goals and bills use Settings."
        onClose={onClose}
        footer={
          <>
            <Button label="Cancel" variant="ghost" onClick={onClose} />
            <Button label="Replace my data" variant="destructive" isDisabled={!parsed} isLoading={busy && !!parsed} onClick={confirm} />
          </>
        }>
        <VStack gap={4}>
        <FileInput
          label="Backup file"
          mode="dropzone"
          accept=".csv,.xlsx,.xls"
          value={file}
          onChange={onPick}
          isLoading={busy && !parsed}
        />
        {error ? <Banner status="error" title="Couldn't use this file" description={error} /> : null}
        {parsed ? (
          <Banner
            status="warning"
            title={`${parsed.valid.length} transactions ready to import`}
            description={`${parsed.skipped ? `${parsed.skipped} invalid row(s) will be skipped. ` : ''}Importing replaces your ${transactions.length} current transaction(s).`}
          />
        ) : null}
        <Text type="supporting" color="secondary">
          Nothing changes until you confirm.
        </Text>
      </VStack>
      </DialogFrame>
    </Dialog>
  );
}
