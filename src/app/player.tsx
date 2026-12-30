import { Redirect } from 'expo-router';

import { useWide } from '@/components/look';
import { NowPlaying } from '@/components/Player';

export default function PlayerScreen() {
  const { wide } = useWide();
  return wide ? <Redirect href="/" /> : <NowPlaying />;
}
