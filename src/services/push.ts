import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { Push } from '@/services/push.types';

const kind = Platform.OS === 'ios' ? 'apns' : 'fcm';

// While the app is open the phone is in the list as a living device, and nothing needs to pop up.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
});

export const push: Push = {
  kind,
  async address(ask, channel) {
    try {
      // Android asks for the permission only when there is a channel. Its name here is the one the server sends to.
      // eslint-disable-next-line import/namespace -- it is there, the rule does not see through the library's export
      if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('wake', { name: channel, importance: Notifications.AndroidImportance.HIGH });
      let allowed = (await Notifications.getPermissionsAsync()).granted;
      if (!allowed && ask) allowed = (await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } })).granted;
      if (!allowed) return null;
      const { data } = await Notifications.getDevicePushTokenAsync();
      return typeof data === 'string' ? { kind, token: data } : null;
    } catch (e) {
      console.warn('push', e); // no Google services, or the app was built without its Firebase file
      return null;
    }
  },
  onTap(handler) {
    const take = () => {
      Notifications.clearLastNotificationResponse();
      handler();
    };
    Notifications.addNotificationResponseReceivedListener(take);
    // The tap that started the app came before anybody could listen.
    if (Notifications.getLastNotificationResponse()) take();
  },
};
