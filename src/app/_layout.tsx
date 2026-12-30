import { Onest_400Regular, Onest_500Medium, Onest_700Bold, Onest_800ExtraBold, useFonts } from '@expo-google-fonts/onest';
import { getLocales } from 'expo-localization';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LookProvider, useLook, useWide } from '@/components/look';
import { Shell } from '@/components/Shell';
import { SignIn } from '@/components/SignIn';
import { TrackMenuProvider } from '@/components/tracks';
import { Notices } from '@/components/ui';
import { app } from '@/services/app';
import { useApp } from '@/services/hooks';

const locale = getLocales()[0];
void app.start(locale?.languageCode === 'ru' ? 'ru' : 'en').catch((e) => console.error('start', e));

function Screens() {
  const { c } = useLook();
  const { wide } = useWide();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background }, animation: wide || Platform.OS === 'web' ? 'none' : 'default' }} />;
}

function Body() {
  const { phase } = useApp();
  const look = useLook();
  const path = usePathname();
  // A theme link shows its preview to anybody, signed in or not.
  const open = path === '/t';
  return (
    <View style={{ flex: 1, backgroundColor: look.c.background }}>
      <StatusBar style={look.dark ? 'light' : 'dark'} />
      {phase === 'starting' ? null : phase === 'out' && !open ? (
        <SignIn region={locale?.regionCode === 'RU' ? 'ru' : 'eu'} />
      ) : phase === 'out' ? (
        <Screens />
      ) : (
        <TrackMenuProvider>
          <Shell><Screens /></Shell>
        </TrackMenuProvider>
      )}
      <Notices />
    </View>
  );
}

export default function Root() {
  const [fonts, failed] = useFonts({ Onest_400Regular, Onest_500Medium, Onest_700Bold, Onest_800ExtraBold });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') app.awake(); else app.tuneAir(); });
    const online = () => app.awake();
    if (Platform.OS === 'web') window.addEventListener('online', online);
    return () => {
      sub.remove();
      if (Platform.OS === 'web') window.removeEventListener('online', online);
    };
  }, []);
  if (!fonts && !failed) return null;
  return (
    <SafeAreaProvider>
      <LookProvider><Body /></LookProvider>
    </SafeAreaProvider>
  );
}
