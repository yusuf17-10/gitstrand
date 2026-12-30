function getErrorMessage(data, fallback) {
  if (typeof data?.error === 'string') return data.error;
  if (typeof data?.error?.message === 'string') return data.error.message;
  if (typeof data?.message === 'string') return data.message;
  return fallback;
}

export async function api(path, { method = 'GET', body } = {}) {
  const token = localStorage.getItem('token');
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Could not reach the server');
  }

  const data = await response.json().catch(() => ({}));
  const publicAuth = path.startsWith('/api/auth/login') || path.startsWith('/api/auth/register');
  if (response.status === 401 && !publicAuth) {
    localStorage.removeItem('token');
    if (!window.location.pathname.startsWith('/login')) {
      window.location.assign('/login');
    }
  }
  if (!response.ok) {
    throw new Error(getErrorMessage(data, 'Request failed'));
  }
  return data;
}

export async function downloadFile(path, fileName) {
  const token = localStorage.getItem('token');
  let response;
  try {
    response = await fetch(path, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new Error('Could not reach the server');
  }

  if (response.status === 401) {
    localStorage.removeItem('token');
    if (!window.location.pathname.startsWith('/login')) window.location.assign('/login');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(getErrorMessage(data, 'Could not download document'));
  }

  const url = window.URL.createObjectURL(await response.blob());
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = fileName || 'document';
  window.document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}
