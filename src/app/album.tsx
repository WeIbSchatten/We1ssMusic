import { useLocalSearchParams } from 'expo-router';

import { CollectionTop } from '@/components/Collection';
import { TrackList } from '@/components/tracks';
import { albumPin } from '@/services/downloads';
import { useApp } from '@/services/hooks';

export default function Album() {
  const app = useApp();
  const { artist = '', album = '' } = useLocalSearchParams<{ artist: string; album: string }>();
  const tracks = [...app.library.state.tracks.values()].filter((t) => !t.deleted && t.album === album && (t.album_artist || t.artist) === artist).sort((a, b) => a.disc_no - b.disc_no || a.track_no - b.track_no || a.title.localeCompare(b.title));
  const refs = tracks.map((t) => `lib:${t.id}`);
  const year = tracks.find((t) => t.year)?.year;
  return <TrackList numbered rows={refs.map((ref) => ({ key: ref, ref }))} header={<CollectionTop title={album} note={[artist, year].filter(Boolean).join(' · ')} seed={album} cover={refs[0]} refs={refs} pin={albumPin(artist, album)} />} />;
}
