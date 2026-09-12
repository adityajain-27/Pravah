import { Stack } from 'expo-router';

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Screen name="hero" />
      <Stack.Screen name="language" />
      <Stack.Screen name="role" />
      <Stack.Screen name="login" />
      <Stack.Screen name="forgot" />
    </Stack>
  );
}