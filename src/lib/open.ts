import { Linking } from 'react-native';

import { inTauri, invoke } from '@/lib/desktop';

/** Opens a page in the browser. The desktop window itself never leaves the app. */
export async function openPage(url: string): Promise<void> {
  if (inTauri) await invoke('open_url', { url });
  else await Linking.openURL(url);
}
