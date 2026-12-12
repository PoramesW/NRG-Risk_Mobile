import type { User } from '@/types';
import { API_BASE_URL } from '@/utils/constants';

const TOKEN_KEY = 'nrg_admin_access_token';

interface BackendUser {
  id: number;
  username: string;
  email: string;
  role: string;
}

interface LoginResponse {
  access_token: string;
  token_type: string;
  user: BackendUser;
}

function getToken(): string | null {
  return typeof localStorage !== 'undefined'
    ? localStorage.getItem(TOKEN_KEY)
    : null;
}

function saveToken(token: string): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(TOKEN_KEY, token);
  }
}

function clearToken(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(TOKEN_KEY);
  }
}

function mapUser(data: BackendUser): User {
  return {
    id: String(data.id),
    name: data.username,
    email: data.email,
    role: data.role.toLowerCase() === 'admin' ? 'Admin' : 'User',
    department: 'NRG Risk Administration',
  };
}

async function getError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    return typeof data.detail === 'string'
      ? data.detail
      : 'Authentication failed. Please try again.';
  } catch {
    return `Request failed (${response.status})`;
  }
}

export async function loginUser(
  email: string,
  password: string
): Promise<User> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
    }),
  });

  if (!response.ok) {
    throw new Error(await getError(response));
  }

  const data: LoginResponse = await response.json();

  if (data.user.role.toLowerCase() !== 'admin') {
    throw new Error('This account does not have Admin permission.');
  }

  saveToken(data.access_token);
  return mapUser(data.user);
}

export async function fetchCurrentUser(): Promise<User> {
  const token = getToken();

  if (!token) {
    throw new Error('No active session.');
  }

  const response = await fetch(`${API_BASE_URL}/auth/me`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    clearToken();
    throw new Error('Session expired. Please sign in again.');
  }

  const data: BackendUser = await response.json();

  if (data.role.toLowerCase() !== 'admin') {
    clearToken();
    throw new Error('Admin permission required.');
  }

  return mapUser(data);
}

export async function logoutUser(): Promise<void> {
  clearToken();
}

export async function registerUser(
  name: string,
  email: string,
  password: string
): Promise<User> {
  throw new Error('Registration is not available in Admin Web.');
}