import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://api.pravah-ner.tech/api/v1';
const ROUTER_URL = process.env.EXPO_PUBLIC_ROUTER_URL || 'https://router.pravah-ner.tech';

export const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

export const routerClient = axios.create({
  baseURL: ROUTER_URL,
  timeout: 15000,
});

// Attach Bearer token to every request
apiClient.interceptors.request.use(async (config) => {
  try {
    const token = await SecureStore.getItemAsync('accessToken');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  } catch {}
  return config;
});

// On 401, try refresh once
apiClient.interceptors.response.use(
  (r) => r,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      try {
        const rt = await SecureStore.getItemAsync('refreshToken');
        if (rt) {
          const { data } = await axios.post(`${BASE_URL}/auth/refresh`, { refresh_token: rt });
          const tokens = data?.data;
          if (tokens?.access_token) {
            await SecureStore.setItemAsync('accessToken', tokens.access_token);
            await SecureStore.setItemAsync('refreshToken', tokens.refresh_token);
            original.headers.Authorization = `Bearer ${tokens.access_token}`;
            return apiClient(original);
          }
        }
      } catch {}
    }
    return Promise.reject(error);
  }
);
