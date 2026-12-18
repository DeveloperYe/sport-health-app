/**
 * 账号接口：注册 / 登录 / 退出（真后端）。
 *
 * 后端约定：
 *   POST ?action=register {username, phone, password} → 201 {ok, token, user}
 *   POST ?action=login    {phone, password}          → 200 {ok, token, user}
 *   POST ?action=logout                              → 200 {ok}
 *
 * 云端没配置（本地开发 / CI 未注入密钥）时**不静默失败**：返回 not_configured，
 * 由调用方决定是提示用户还是回退到本机账号。
 */

import { apiRequest, setSession, getSession, errorText } from './api-client.js'
import { isApiConfigured } from '@/config/api-config.js'

export function isCloudAuthReady() {
  return isApiConfigured()
}

function saveAuth(data) {
  const user = data && data.user ? data.user : {}
  const session = {
    token: data.token,
    username: user.username || '',
    phoneTail: user.phoneTail || '',
    userId: user.id || 0,
    since: Date.now(),
  }
  setSession(session)
  return session
}

export async function apiRegister({ username, phone, password }) {
  const r = await apiRequest('register', {
    method: 'POST',
    auth: false,
    body: { username, phone, password },
  })
  if (!r.ok) return { ok: false, error: r.error, message: errorText(r.error) }
  return { ok: true, session: saveAuth(r.data) }
}

export async function apiLogin({ phone, password }) {
  const r = await apiRequest('login', { method: 'POST', auth: false, body: { phone, password } })
  if (!r.ok) return { ok: false, error: r.error, message: errorText(r.error) }
  return { ok: true, session: saveAuth(r.data) }
}

export async function apiLogout() {
  const s = getSession()
  if (s && s.token) {
    // 退出失败不阻塞本地清理（token 可能已过期）
    await apiRequest('logout', { method: 'POST' }).catch(() => {})
  }
  setSession(null)
  return true
}

/** 给「我的」页账号卡用：有云端会话就返回它，否则 null */
export function cloudSession() {
  return getSession()
}
