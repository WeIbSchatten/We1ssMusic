import { CollectionTop } from '@/components/Collection';
import { TrackList } from '@/components/tracks';
import { Empty } from '@/components/ui';
import { useApp } from '@/services/hooks';

export default function Likes() {
  const app = useApp();
  const refs = app.entries('like').map((e) => e.key);
  return <TrackList rows={refs.map((ref) => ({ key: ref, ref }))} header={<CollectionTop title={app.t('likes')} seed="likes" refs={refs} pin="likes" />} empty={<Empty icon="heart" title={app.t('emptyList')} text={app.t('emptyLikes')} />} />;
}
