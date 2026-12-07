import { compressCarImage } from './imageCompression.ts';

export async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { error: text || 'Unexpected server response' };
  }

  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`);
  }

  return data as T;
}

function readImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Unable to read ${file.name || 'the selected image'}.`));
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsDataURL(file);
  });
}

export async function uploadVehicleImage(file: File, token: string): Promise<{ url: string }> {
  const image = await readImageFile(file);
  return apiRequest<{ url: string }>('/api/upload-image', {
    method: 'POST',
    body: { image },
    token,
  });
}

export async function uploadVehicleImages(files: File[], token: string): Promise<string[]> {
  const images: string[] = [];
  for (const file of files) {
    // Compress each car photo to at most 2 MB before sending it to the server.
    const prepared = await compressCarImage(file);
    images.push(await readImageFile(prepared));
  }
  const result = await apiRequest<{ urls: string[] }>('/api/upload-images', {
    method: 'POST',
    body: { images },
    token,
  });
  return result.urls;
}
