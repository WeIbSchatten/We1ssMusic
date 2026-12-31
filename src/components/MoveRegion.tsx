import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Group } from '@/components/Group';
import { useLook } from '@/components/look';
import { Button, Field, Sheet, T } from '@/components/ui';
import { ApiError } from '@/data/api';
import type { Region } from '@/data/types';
import { size } from '@/lib/format';
import { errorKey } from '@/lib/i18n';
import { useApp } from '@/services/hooks';

interface Move { state: 'copying' | 'frozen' | 'moved' | 'cancelled'; region: Region; reason: string; done_bytes: number; total_bytes: number }

/** Takes the account to the other region. Shown only when this server has a neighbour. */
export function MoveRegion() {
  const app = useApp();
  const { c } = useLook();
  const [move, setMove] = useState<Move | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const home = app.me?.region;
  const { peer } = app.server;
  const going = move?.state === 'copying' || move?.state === 'frozen';

  useEffect(() => {
    let on = true;
    const look = () => app.api.call<Move>('GET', '/v1/move').then((m) => on && setMove(m), (e) => {
      if (!on || !(e instanceof ApiError)) return;
      if (e.code === 'not_found') setMove(null); // none was started, or we are in the new region already
      else if (e.code === 'moving') setMove((m) => m && { ...m, state: 'frozen' });
    });
    void look();
    const timer = going ? setInterval(() => void look(), 3000) : undefined;
    return () => { on = false; clearInterval(timer); };
  }, [app, home, going]);

  if (!home || !peer || peer === home) return null;
  const name = (r: Region) => app.t(r === 'ru' ? 'regionRu' : 'regionEu');
  const start = () => void app.act(async () => {
    setBusy(true);
    try {
      setMove(await app.api.call<Move>('POST', '/v1/move', { to: peer, confirm }));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  });
  const share = move?.total_bytes ? Math.min(1, move.done_bytes / move.total_bytes) : 0;
  return (
    <Group title={app.t('region')}>
      <T>{name(home)}</T>
      {going ? (
        <>
          <T color="muted">{move.state === 'frozen' ? app.t('eMoving') : app.t('moveGoing')}</T>
          <View role="progressbar" aria-valuenow={Math.round(share * 100)} style={{ height: 6, borderRadius: 3, backgroundColor: c.line }}><View style={{ height: 6, borderRadius: 3, width: `${share * 100}%`, backgroundColor: c.accent }} /></View>
          <T kind="small" color="muted">{app.t('moveProgress', { done: size(move.done_bytes, app.lang), total: size(move.total_bytes, app.lang) })}</T>
          {move.state === 'copying' ? <Button label={app.t('moveStop')} onPress={() => void app.act(async () => { await app.api.call('DELETE', '/v1/move'); setMove(null); })} /> : null}
        </>
      ) : (
        <>
          {move?.state === 'cancelled' && move.reason ? <T color="danger">{app.t(errorKey(move.reason) === 'eGeneral' ? 'moveFailed' : errorKey(move.reason))}</T> : null}
          <Button label={app.t('moveRegion')} onPress={() => setConfirm('')} />
        </>
      )}
      <Sheet open={confirm !== null} title={app.t('moveTo', { region: name(peer) })} onClose={() => setConfirm(null)}>
        <T color="muted">{app.t('moveText')}</T>
        <Field label={app.t('moveConfirm')} value={confirm ?? ''} onChangeText={setConfirm} autoCapitalize="none" autoCorrect={false} inputMode="email" placeholder={app.me?.email} />
        <Button kind="main" busy={busy} disabled={confirm?.trim().toLowerCase() !== app.me?.email} label={app.t('moveRegion')} onPress={start} />
      </Sheet>
    </Group>
  );
}
