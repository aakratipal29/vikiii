import axios from 'axios';
import type {
  ApiSuccessResponse,
  AuthResponseData,
  AuthUser,
  HealthCheckData,
  UserProfile,
} from '@vikiii/shared';
import { frontendEnv } from '../config/env';

let tokenGetter: () => string | null = () => null;

export function setAuthTokenGetter(getter: () => string | null): void {
  tokenGetter = getter;
}

export const apiClient = axios.create({
  baseURL: frontendEnv.VITE_API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = tokenGetter();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export async function fetchHealthStatus(): Promise<HealthCheckData> {
  const response = await apiClient.get<ApiSuccessResponse<HealthCheckData>>('/health');
  return response.data.data;
}

export async function registerAccount(payload: {
  email: string;
  password: string;
  fullName?: string;
  timezone?: string;
}): Promise<AuthResponseData> {
  const response = await apiClient.post<ApiSuccessResponse<AuthResponseData>>(
    '/auth/register',
    payload
  );
  return response.data.data;
}

export async function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<AuthResponseData> {
  const response = await apiClient.post<ApiSuccessResponse<AuthResponseData>>(
    '/auth/login',
    payload
  );
  return response.data.data;
}

export async function logoutAccount(): Promise<void> {
  await apiClient.post('/auth/logout');
}

export async function fetchCurrentUser(): Promise<{ user: AuthUser; profile: UserProfile }> {
  const response = await apiClient.get<
    ApiSuccessResponse<{ user: AuthUser; profile: UserProfile }>
  >('/auth/me');
  return response.data.data;
}

export async function updateMyProfile(payload: {
  fullName?: string | null;
  timezone?: string;
}): Promise<UserProfile> {
  const response = await apiClient.patch<ApiSuccessResponse<UserProfile>>('/profile', payload);
  return response.data.data;
}
