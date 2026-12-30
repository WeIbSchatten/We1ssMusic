import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { useLook } from '@/components/look';
import { Page } from '@/components/Shell';
import { Button, Empty, Field, T } from '@/components/ui';
import { openPage } from '@/lib/open';
import { useApp } from '@/services/hooks';

interface Queue {
  artists: { id: string; name: string; bio: string; links: string }[];
  releases: { id: string; title: string; genre: string; artist: string; files: { id: string; title: string; url: string }[] }[];
  complaints: { id: string; object_id: string; kind: 'copyright' | 'abuse' | 'other'; contact: string; text: string; reply: string }[];
}

export default function Moderation() {
  const app = useApp();
  const { c, radius } = useLook();
  const [queue, setQueue] = useState<Queue | null>(null);
  const [reason, setReason] = useState('');
  const load = useCallback(() => app.act(async () => setQueue(await app.api.call<Queue>('GET', '/v1/moderation'))), [app]);
  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);
  const decide = (what: string, id: string, accept: boolean) => () => void app.act(async () => {
    await app.api.call('POST', '/v1/moderation', { what, id, accept, reason });
    setReason('');
    await load();
  });
  const card = { padding: 16, gap: 8, borderRadius: radius, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line } as const;
  const answers = (what: string, id: string) => (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Button kind="main" label={app.t('accept')} onPress={decide(what, id, true)} />
      <Button kind="danger" label={app.t('decline')} onPress={decide(what, id, false)} />
    </View>
  );
  const nothing = queue && !queue.artists.length && !queue.releases.length && !queue.complaints.length;
  return (
    <Page title={app.t('moderation')} back>
      {nothing ? <Empty icon="check" title={app.t('nothingToReview')} /> : <Field label={app.t('reason')} value={reason} onChangeText={setReason} maxLength={500} />}
      {queue?.complaints.map((x) => (
        <View key={x.id} style={[card, { borderColor: c.danger }]}>
          <T kind="strong">{app.t('complaints')} · {app.t(x.kind)}</T>
          <T>{x.text}</T>
          <T kind="small" color="muted">{x.contact} · {x.object_id}</T>
          {x.reply ? <T kind="small">{app.t('reply')}: {x.reply}</T> : null}
          {answers('complaint', x.id)}
        </View>
      ))}
      {queue?.artists.map((a) => (
        <View key={a.id} style={card}>
          <T kind="strong">{app.t('artist')} · {a.name}</T>
          <T color="muted">{a.bio}</T>
          <T kind="small">{a.links}</T>
          {answers('artist', a.id)}
        </View>
      ))}
      {queue?.releases.map((r) => (
        <View key={r.id} style={card}>
          <T kind="strong">{r.artist} — {r.title}</T>
          <T kind="small" color="muted">{r.genre}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{r.files.map((f) => <Button key={f.id} icon="play" label={f.title} onPress={() => void openPage(f.url)} />)}</View>
          {answers('release', r.id)}
        </View>
      ))}
    </Page>
  );
}
