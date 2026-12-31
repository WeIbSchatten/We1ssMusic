import { Redirect } from 'expo-router';

/** Android brings the person here on the way back from the browser; the sign-in screen has the answer already. */
export default function AuthReturn() {
  return <Redirect href="/" />;
}
