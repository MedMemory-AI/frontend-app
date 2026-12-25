// client.ts
import axios from 'axios';

import { API_BASE_URL, API_TIMEOUT_MS } from '../constants';

import { setupInterceptors } from './interceptors';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

const authHandlers = setupInterceptors(apiClient);

export function setUnauthorizedHandler(handler: () => Promise<void>): void {
  authHandlers.onUnauthorized = handler;
}

export type ApiClient = typeof apiClient;
