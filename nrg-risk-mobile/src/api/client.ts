
import { API_BASE_URL, REQUEST_TIMEOUT_MS } from './config';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST';
  body?: unknown;
  token?: string | null;
  timeoutMs?: number;
};

const FIELD_MESSAGES: Record<string, string> = {
  username: 'ชื่อบัญชีต้องมีอย่างน้อย 6 ตัวอักษร',
  email: 'รูปแบบอีเมลไม่ถูกต้อง',
  password: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร',
};

const THAI_PATTERN = /[\u0E00-\u0E7F]/;

function readDetail(detail: unknown): string {
  if (typeof detail === 'string') return detail;

  if (Array.isArray(detail)) {
    const messages = detail.map((item: any) => {
      const msg =
        typeof item?.msg === 'string'
          ? item.msg.replace(/^Value error, /, '')
          : '';

      if (THAI_PATTERN.test(msg)) return msg;

      const field = Array.isArray(item?.loc)
        ? item.loc[item.loc.length - 1]
        : undefined;

      return FIELD_MESSAGES[field as string] ?? 'ข้อมูลไม่ถูกต้อง';
    });

    return Array.from(new Set(messages)).join('\n');
  }

  return 'เกิดข้อผิดพลาดจากเซิร์ฟเวอร์';
}

export async function apiRequest<T>(
  path: string,
  {
    method = 'GET',
    body,
    token,
    timeoutMs = REQUEST_TIMEOUT_MS,
  }: RequestOptions = {},
): Promise<T> {
  const requestUrl = `${API_BASE_URL}${path}`;

  // แสดง URL ที่แอปกำลังเรียก โดยไม่แสดง Token หรือข้อมูลผู้ใช้
  console.log('[NRG API]', requestUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;

  try {
    response = await fetch(requestUrl, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    console.error('[NRG API ERROR]', error);

    throw new ApiError(
      'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบว่า Backend เปิดอยู่',
      0
    );
  } finally {
    clearTimeout(timer);
  }

  let data: any = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    // console.error('[NRG API RESPONSE]', response.status, data);
    console.error('[NRG API RESPONSE]', requestUrl, response.status, data);
    
    throw new ApiError(
      readDetail(data?.detail),
      response.status
    );
  }

  return data as T;
}
