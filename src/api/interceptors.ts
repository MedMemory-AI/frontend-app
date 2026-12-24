// interceptors.ts
import {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from 'axios';

import { ApiError, parseApiError } from './errors';
import { getAccessToken } from './tokenStorage';

function isFormData(data: unknown): data is FormData {
  return typeof FormData !== 'undefined' && data instanceof FormData;
}

async function attachAccessToken(
  config: InternalAxiosRequestConfig,
): Promise<InternalAxiosRequestConfig> {
  if (isFormData(config.data)) {
    config.headers.delete('Content-Type');
    config.transformRequest = [
      (data) => data,
    ];
  }

  if (config.skipAuth) {
    return config;
  }

  const token = await getAccessToken();

  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }

  return config;
}

type Logout = () => Promise<void>;
type AuthHandlers = {
  onUnauthorized?: Logout;
  pending?: Promise<void>;
};

const authKey = Symbol.for('medmemory.authInterceptors');
type AuthClient = AxiosInstance & { [authKey]?: AuthHandlers };

export function setupInterceptors(client: AuthClient): AuthHandlers {
  const existing = client[authKey];
  if (existing) return existing;

  const handlers: AuthHandlers = {};

  client.interceptors.request.use(
    (config) => attachAccessToken(config),
    (error: AxiosError) => Promise.reject(error),
  );

  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const apiError = parseApiError(error);

      if (apiError.status === 401 && !error.config?.skipAuth) {
        const logout = handlers.onUnauthorized;
        if (logout && !handlers.pending) {
          handlers.pending = Promise.resolve().then(logout).finally(() => {
            handlers.pending = undefined;
          });
        }
        await handlers.pending;
      }

      return Promise.reject(apiError);
    },
  );

  client[authKey] = handlers;
  return handlers;
}

export { ApiError };
