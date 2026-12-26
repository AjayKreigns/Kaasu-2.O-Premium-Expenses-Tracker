import {useState} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {Center} from '@astryxdesign/core/Center';
import {VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Button} from '@astryxdesign/core/Button';
import {Avatar} from '@astryxdesign/core/Avatar';
import {verifyPin} from '../lib/pin';

export function LockScreen({onUnlock}: {onUnlock: () => void}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!pin) return;
    setBusy(true);
    const ok = await verifyPin(pin);
    setBusy(false);
    if (ok) onUnlock();
    else {
      setError(true);
      setPin('');
    }
  };

  return (
    <Center height="100vh">
      <Card padding={6} width={360}>
        <VStack gap={4} hAlign="center">
          <Avatar name="Kaasu" src="./logo.png" size="lg" />
          <VStack gap={1} hAlign="center">
            <Heading level={2} accessibilityLevel={1}>
              Kaasu is locked
            </Heading>
            <Text type="supporting" color="secondary">
              Enter your PIN to continue.
            </Text>
          </VStack>
          <TextInput
            label="PIN"
            isLabelHidden
            type="password"
            inputMode="numeric"
            autoComplete="off"
            placeholder="PIN"
            value={pin}
            onChange={v => {
              setPin(v.replace(/\D/g, '').slice(0, 8));
              setError(false);
            }}
            onKeyDown={e => e.key === 'Enter' && submit()}
            hasAutoFocus
            status={error ? {type: 'error', message: 'That PIN is not right'} : undefined}
            width="100%"
          />
          <Button label="Unlock" variant="primary" width="100%" isLoading={busy} isDisabled={pin.length < 4} onClick={submit} />
          <Text type="supporting" color="secondary" justify="center">
            Forgot it? Clear this site's data in your browser settings. Your auto-backup or a downloaded backup can restore everything.
          </Text>
        </VStack>
      </Card>
    </Center>
  );
}
