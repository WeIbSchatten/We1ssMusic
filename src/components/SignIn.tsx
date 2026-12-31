import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';

import { Mark } from '@/components/icons';
import { useLook, useWide } from '@/components/look';
import { Button, Chips, Field, T } from '@/components/ui';
import { ApiError } from '@/data/api';
import type { Region, Session } from '@/data/types';
import { app, deviceName } from '@/services/app';
import { type Provider, type WebTicket, canUseBrowser, signInWithBrowser } from '@/services/browser';
import { SERVERS } from '@/services/config';
import { useApp } from '@/services/hooks';

const platform = () => (Platform.OS === 'web' ? ({ Windows: 'windows', Mac: 'macos', Linux: 'linux' }[deviceName()] ?? 'web') : Platform.OS);
/** What Apple or Google has said, kept while the person is asked for an invite. */
type Proof = WebTicket | { provider: Provider; token: string; name: string };
type Step = 'email' | 'code' | 'invite' | 'elsewhere';

export function SignIn({ region: guess }: { region: Region }) {
  useApp();
  const { c } = useLook();
  const { wide } = useWide();
  const [region, setRegion] = useState<Region>(guess);
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [invite, setInvite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [giveUp, setGiveUp] = useState<{ now: () => void } | null>(null); // while the browser is open
  const [providers, setProviders] = useState<string[]>([]);
  const [web, setWeb] = useState<Provider[]>([]);
  const [proof, setProof] = useState<Proof | null>(null);

  useEffect(() => {
    let on = true;
    app.api.base = SERVERS[region];
    app.api.raw<{ providers: string[]; web?: Provider[] }>('GET', '/v1/region').then((r) => {
      if (!on) return;
      setProviders(r.providers);
      setWeb(canUseBrowser ? (r.web ?? []) : []);
    }, () => {});
    return () => { on = false; };
  }, [region]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      const known = e instanceof ApiError ? e : new ApiError('general', 0);
      if (known.code === 'invite_required') setStep('invite');
      else if (known.code === 'account_elsewhere') setStep('elsewhere');
      else if (known.code === 'moving') setError(app.t('eMoving'));
      else if (known.code === 'token_invalid') setError(app.t('eWeb'));
      else setError(app.t(({ code_invalid: 'eCode', invite_invalid: 'eInvite', too_many_requests: 'eMany', email_invalid: 'eEmail', blocked: 'eBlocked', offline: 'eOffline', unavailable: 'eOffline' } as const)[known.code as 'offline'] ?? 'eGeneral'));
    } finally {
      setBusy(false);
    }
  };
  const send = () => run(async () => {
    await app.api.raw('POST', '/v1/auth/code', { email, lang: app.lang });
    setCode('');
    setProof(null);
    setStep('code');
  });
  const enter = (anyway = false, known = proof) => run(async () => {
    const more = { invite, lang: app.lang, create_anyway: anyway, device: { name: deviceName(), platform: platform() } };
    const session = known
      ? await app.api.raw<Session>('POST', '/v1/auth/provider', { ...known, ...more })
      : await app.api.raw<Session>('POST', '/v1/auth/verify', { email, code, ...more });
    await app.enter(session);
  });
  const withApple = () => run(async () => {
    const r = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL, AppleAuthentication.AppleAuthenticationScope.FULL_NAME] }).catch(() => null);
    if (!r?.identityToken) return;
    const token: Proof = { provider: 'apple', token: r.identityToken, name: [r.fullName?.givenName, r.fullName?.familyName].filter(Boolean).join(' ') };
    setProof(token);
    await enter(false, token);
  });
  const inBrowser = (provider: Provider) => run(async () => {
    const ticket = await signInWithBrowser(app.api, provider, (now) => setGiveUp({ now })).finally(() => setGiveUp(null));
    if (!ticket) return;
    setProof(ticket);
    await enter(false, ticket);
  });
  const appleHere = Platform.OS === 'ios' && providers.includes('apple');

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <View role="main" style={{ width: '100%', maxWidth: 400, gap: 20 }}>
          <View style={{ gap: 14, alignItems: wide ? 'center' : 'flex-start', marginBottom: 10 }}>
            <Mark size={64} color={c.accent} second={c.accent2} />
            <T kind="hero" style={{ textAlign: wide ? 'center' : 'left' }}>{app.t('welcome')}</T>
          </View>
          {step === 'email' ? (
            <>
              <Field label={app.t('email')} value={email} onChangeText={setEmail} inputMode="email" autoCapitalize="none" autoComplete="email" autoCorrect={false} onSubmitEditing={() => void send()} error={error || undefined} />
              <View style={{ gap: 8 }}>
                <T kind="label" color="muted">{app.t('region')}</T>
                <Chips options={[{ id: 'eu', label: app.t('regionEu') }, { id: 'ru', label: app.t('regionRu') }]} value={region} onChange={setRegion} />
                <T kind="small" color="muted">{app.t('regionHint')}</T>
              </View>
              <Button kind="main" busy={busy} disabled={!email.trim()} label={app.t('continue')} onPress={() => void send()} />
              {giveUp ? (
                <>
                  <T color="muted">{app.t('webWait')}</T>
                  <Button label={app.t('cancel')} onPress={giveUp.now} />
                </>
              ) : (
                <>
                  {appleHere || web.includes('apple') ? <Button label={app.t('withApple')} onPress={() => void (appleHere ? withApple() : inBrowser('apple'))} /> : null}
                  {web.includes('google') ? <Button label={app.t('withGoogle')} onPress={() => void inBrowser('google')} /> : null}
                </>
              )}
            </>
          ) : step === 'code' ? (
            <>
              <T color="muted">{app.t('codeSent', { email })}</T>
              <Field label={app.t('code')} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus onSubmitEditing={() => void enter()} error={error || undefined} style={{ fontSize: 24, letterSpacing: 8 }} />
              <Button kind="main" busy={busy} disabled={code.length !== 6} label={app.t('signIn')} onPress={() => void enter()} />
              <Button kind="quiet" label={app.t('newCode')} onPress={() => void send()} />
              <Button kind="quiet" label={app.t('back')} onPress={() => { setStep('email'); setError(''); }} />
            </>
          ) : step === 'invite' ? (
            <>
              <T color="muted">{app.t('inviteHint')}</T>
              <Field label={app.t('invite')} value={invite} onChangeText={setInvite} autoCapitalize="characters" autoCorrect={false} autoFocus placeholder="XXXX-XXXX-XXXX" onSubmitEditing={() => void enter()} error={error || undefined} />
              <Button kind="main" busy={busy} disabled={!invite.trim()} label={app.t('continue')} onPress={() => void enter()} />
            </>
          ) : (
            <>
              <T kind="heading">{app.t('elsewhere')}</T>
              <T color="muted">{app.t('elsewhereText')}</T>
              <Button kind="main" label={app.t('goThere')} onPress={() => { setRegion(region === 'eu' ? 'ru' : 'eu'); setStep('email'); }} />
              <Button busy={busy} label={app.t('createHere')} onPress={() => void enter(true)} />
              {error ? <T color="danger">{error}</T> : null}
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
