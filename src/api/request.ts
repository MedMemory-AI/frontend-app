// request.ts
import { AxiosRequestConfig, AxiosResponse } from 'axios';
import { Platform } from 'react-native';

import { API_BASE_URL } from '../constants';
import type { ApiResponse } from '../types';

import { apiClient } from './client';
import { ApiError, type ApiRequestConfig } from './errors';
import { getAccessToken } from './tokenStorage';

type ResponseBody<T> = T | ApiResponse<T>;

function unwrapResponse<T>(data: ResponseBody<T>): T {
  if (data !== null && typeof data === 'object' && 'data' in data) {
    return (data as ApiResponse<T>).data;
  }

  return data as T;
}

export async function request<T>(
  config: ApiRequestConfig,
): Promise<T> {
  const response: AxiosResponse<ResponseBody<T>> = await apiClient.request(config);
  return unwrapResponse(response.data);
}

export const api = {
  get<T>(url: string, config?: ApiRequestConfig): Promise<T> {
    return request<T>({ ...config, method: 'GET', url });
  },

  post<T>(url: string, data?: unknown, config?: ApiRequestConfig): Promise<T> {
    return request<T>({ ...config, method: 'POST', url, data });
  },

  put<T>(url: string, data?: unknown, config?: ApiRequestConfig): Promise<T> {
    return request<T>({ ...config, method: 'PUT', url, data });
  },

  patch<T>(url: string, data?: unknown, config?: ApiRequestConfig): Promise<T> {
    return request<T>({ ...config, method: 'PATCH', url, data });
  },

  delete<T>(url: string, config?: ApiRequestConfig): Promise<T> {
    return request<T>({ ...config, method: 'DELETE', url });
  },
};

export type { ApiRequestConfig };

export type UploadProgressHandler = NonNullable<
  AxiosRequestConfig['onUploadProgress']
>;

export type UploadFile = {
  uri: string;
  name: string;
  type: string;
};

export type MultipartFieldValue = string | UploadFile | File | Blob;

function isUploadFile(entry: unknown): entry is UploadFile {
  return (
    typeof entry === 'object' &&
    entry !== null &&
    'uri' in entry &&
    typeof (entry as UploadFile).uri === 'string'
  );
}

export async function buildFormData(
  fields: Record<string, MultipartFieldValue | MultipartFieldValue[]>,
): Promise<FormData> {
  const formData = new FormData();
  const isWeb = Platform.OS === 'web';

  for (const [key, value] of Object.entries(fields)) {
    const values = Array.isArray(value) ? value : [value];

    for (const entry of values) {
      if (!entry) continue;

      if (typeof entry === 'string') {
        formData.append(key, entry);
        continue;
      }

      if (isWeb && (entry instanceof File || entry instanceof Blob)) {
        formData.append(key, entry);
        continue;
      }

      if (isWeb && isUploadFile(entry)) {
        const blob = await fetch(entry.uri).then((response) => response.blob());
        const fileName = String(entry.name || 'upload.pdf');
        const mimeType = String(entry.type || blob.type || 'application/pdf');
        formData.append(
          key,
          new File([blob], fileName, {
            type: mimeType,
          }),
        );
        continue;
      }

      if (isUploadFile(entry)) {
        const fileName = String(entry.name || 'upload.pdf');
        const mimeType = String(entry.type || 'application/pdf');
        formData.append(key, {
          uri: String(entry.uri),
          name: fileName,
          type: mimeType,
        } as any);
      }
    }
  }

  return formData;
}

function buildFullUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  const base = String(API_BASE_URL || '').replace(/\/+$/, '');
  const path = String(url || '').replace(/^\/+/, '');
  return `${base}/${path}`;
}

export async function upload<T>(
  url: string,
  formData: FormData,
  config?: ApiRequestConfig,
): Promise<T> {
  if (Platform.OS === 'web') {
    return request<T>({
      ...config,
      method: 'POST',
      url,
      data: formData,
    });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (!config?.skipAuth) {
    const token = await getAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  if (config?.headers) {
    for (const [k, v] of Object.entries(config.headers as Record<string, unknown>)) {
      if (v !== undefined && v !== null && k.toLowerCase() !== 'content-type') {
        headers[k] = String(v);
      }
    }
  }

  const response = await fetch(buildFullUrl(url), {
    method: 'POST',
    headers,
    body: formData,
  });

  const rawText = await response.text();
  let parsed: any = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = rawText;
  }

  if (!response.ok) {
    const detail =
      parsed && typeof parsed === 'object'
        ? parsed.detail || parsed.message || JSON.stringify(parsed)
        : rawText || `Upload failed with status ${response.status}`;
    throw new ApiError({ message: String(detail), status: response.status });
  }

  return unwrapResponse<T>(parsed);
}

export async function uploadFiles<T>(
  url: string,
  fields: Record<string, MultipartFieldValue | MultipartFieldValue[]>,
  config?: ApiRequestConfig,
): Promise<T> {
  return upload<T>(url, await buildFormData(fields), config);
}