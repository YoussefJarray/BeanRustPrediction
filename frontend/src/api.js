const BASE = import.meta.env.VITE_API_BASE ?? ''

async function handle(response) {
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`
    try {
      const body = await response.json()
      message = body.detail || body.error || message
    } catch {
      /* not JSON, keep the status text */
    }
    throw new Error(message)
  }
  return response.json()
}

export const get = (path) => fetch(BASE + path).then(handle)

export const postJson = (path, body) =>
  fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).then(handle)

export const postForm = (path, form) =>
  fetch(BASE + path, { method: 'POST', body: form }).then(handle)

export const assetUrl = (name) => `${BASE}/api/asset?name=${encodeURIComponent(name)}`
