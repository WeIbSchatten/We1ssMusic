import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/icons';
import { useLook } from '@/components/look';
import { Page } from '@/components/Shell';
import { Button, Empty, Field, IconButton, Sheet, T, Toggle } from '@/components/ui';
import { ApiError } from '@/data/api';
import type { Key } from '@/lib/i18n';
import { useApp } from '@/services/hooks';

interface ArtistState { id: string; name: string; bio: string; links: string; state: 'review' | 'approved' | 'rejected' | 'blocked'; reason: string }
interface Release { id: string; title: string; genre: string; release_at: string; state: string; reason: string; tracks: number; plays: number }
interface Complaint { id: string; object_id: string; kind: 'copyright' | 'abuse' | 'other'; text: string; state: string; reply: string }
const STATE: Record<string, Key> = { review: 'inReview', approved: 'approved', rejected: 'rejected', blocked: 'blocked', hidden: 'hidden', copying: 'copying' };
const TERMS = 1;

export default function Studio() {
  const app = useApp();
  const { c, radius } = useLook();
  const [artist, setArtist] = useState<ArtistState | null | undefined>();
  const [releases, setReleases] = useState<Release[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [form, setForm] = useState({ name: '', bio: '', links: '' });
  const [agreed, setAgreed] = useState(false);
  const [draft, setDraft] = useState<{ title: string; genre: string; tracks: string[]; rights: boolean } | null>(null);
  const [answer, setAnswer] = useState<{ id: string; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const a = await app.api.call<ArtistState>('GET', '/v1/artist');
      setArtist(a);
      setForm({ name: a.name, bio: a.bio, links: a.links });
      setReleases(await app.api.call<Release[]>('GET', '/v1/releases'));
      setComplaints(await app.api.call<Complaint[]>('GET', '/v1/complaints'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setArtist(null);
      else app.fail(e);
    }
  }, [app]);
  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  const apply = () => void app.act(async () => { await app.api.call('POST', '/v1/artist', { ...form, agreed_terms: TERMS }); await load(); });
  const submit = () => void app.act(async () => {
    await app.api.call('POST', '/v1/releases', { ...draft, release_at: new Date().toISOString() });
    setDraft(null);
    await load();
  });
  const mine = [...app.library.state.tracks.values()].filter((t) => !t.deleted && t.state === 'ready').sort((a, b) => a.album.localeCompare(b.album) || a.track_no - b.track_no);
  const card = { padding: 16, gap: 6, borderRadius: radius, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line } as const;
  return (
    <Page title={app.t('studio')} back>
      <T color="muted">{app.t('studioHint')}</T>
      {artist ? <T kind="strong" color={artist.state === 'approved' ? 'good' : artist.state === 'review' ? 'accentText' : 'danger'}>{artist.name} · {app.t(STATE[artist.state]!)}{artist.reason ? ` · ${artist.reason}` : ''}</T> : null}
      {artist === null || artist?.state === 'rejected' ? (
        <View style={{ gap: 14, maxWidth: 560 }}>
          <Field label={app.t('artistName')} value={form.name} onChangeText={(name) => setForm({ ...form, name })} maxLength={80} />
          <Field label={app.t('bio')} value={form.bio} onChangeText={(bio) => setForm({ ...form, bio })} multiline maxLength={1000} />
          <Field label={app.t('links')} value={form.links} onChangeText={(links) => setForm({ ...form, links })} multiline maxLength={500} autoCapitalize="none" />
          <Toggle label={app.t('terms')} value={agreed} onChange={setAgreed} />
          <Button kind="main" disabled={!agreed || !form.name.trim() || !form.links.trim()} label={app.t('apply2')} onPress={apply} />
        </View>
      ) : null}
      {artist?.state === 'approved' ? (
        <>
          <View style={{ flexDirection: 'row' }}><Button kind="main" icon="plus" label={app.t('newRelease')} onPress={() => setDraft({ title: '', genre: '', tracks: [], rights: false })} /></View>
          {releases.length === 0 ? <Empty icon="star" title={app.t('emptyList')} /> : releases.map((r) => (
            <View key={r.id} style={[card, { flexDirection: 'row', alignItems: 'center' }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <T kind="strong">{r.title}</T>
                <T kind="small" color="muted">{[app.t(STATE[r.state] ?? 'inReview'), r.reason, app.t('nTracks', { n: r.tracks }), app.t('plays', { n: r.plays })].filter(Boolean).join(' · ')}</T>
              </View>
              <IconButton name="trash" label={`${app.t('withdraw')}: ${r.title}`} onPress={() => void app.act(async () => { await app.api.call('DELETE', `/v1/releases/${r.id}`); await load(); })} />
            </View>
          ))}
        </>
      ) : null}
      {complaints.length ? <T kind="heading">{app.t('complaints')}</T> : null}
      {complaints.map((x) => (
        <View key={x.id} style={card}>
          <T kind="strong">{app.t(x.kind)} · {x.state}</T>
          <T color="muted">{x.text}</T>
          {x.reply ? <T kind="small">{x.reply}</T> : null}
          {x.state === 'open' ? <Button label={app.t('reply')} onPress={() => setAnswer({ id: x.id, text: x.reply })} /> : null}
        </View>
      ))}
      <Sheet open={!!draft} title={app.t('newRelease')} onClose={() => setDraft(null)}>
        {draft ? (
          <>
            <Field label={app.t('releaseTitle')} value={draft.title} onChangeText={(title) => setDraft({ ...draft, title })} maxLength={150} />
            <Field label={app.t('genre')} value={draft.genre} onChangeText={(genre) => setDraft({ ...draft, genre })} maxLength={60} />
            <T kind="label" color="muted">{app.t('chooseTracks')}</T>
            <View>
              {mine.map((t) => {
                const at = draft.tracks.indexOf(t.id);
                return (
                  <Pressable key={t.id} role="checkbox" aria-checked={at >= 0} aria-label={t.title} onPress={() => setDraft({ ...draft, tracks: at >= 0 ? draft.tracks.filter((id) => id !== t.id) : [...draft.tracks, t.id] })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
                    <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: at >= 0 ? c.accent : c.line, backgroundColor: at >= 0 ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{at >= 0 ? <T kind="small" color="onAccent">{at + 1}</T> : null}</View>
                    <T lines={1} style={{ flex: 1 }}>{[t.title, t.artist].filter(Boolean).join(' — ')}</T>
                  </Pressable>
                );
              })}
            </View>
            <Toggle label={app.t('rights')} value={draft.rights} onChange={(rights) => setDraft({ ...draft, rights })} />
            <Button kind="main" disabled={!draft.title.trim() || !draft.tracks.length || !draft.rights} label={app.t('submit')} onPress={submit} />
          </>
        ) : null}
      </Sheet>
      <Sheet open={!!answer} title={app.t('reply')} onClose={() => setAnswer(null)}>
        <Field label={app.t('reply')} value={answer?.text ?? ''} onChangeText={(text) => setAnswer(answer && { ...answer, text })} multiline maxLength={5000} />
        <Button kind="main" label={app.t('save')} onPress={() => void app.act(async () => { await app.api.call('POST', `/v1/complaints/${answer!.id}/reply`, { text: answer!.text }); setAnswer(null); await load(); })} />
      </Sheet>
      {artist === undefined ? <Icon name="wave" color={c.muted} /> : null}
    </Page>
  );
}
