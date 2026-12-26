/**
 * 云端接口的薄封装：统一拼 URL、带 App Key / token、把 HTTP 状态码翻译成稳定的错误码。
 *
 * 服务端约定（与 names-api 同风格）：
 *   成功 200/201 → { ok:true, ... }
 *   失败         → { ok:false, error:"<稳定机器码>" }
 *   429          → 带 Retry-After
 * 这里**不**把 error 文案直接给用户看，交给调用方映射成中文提示。
 */

import { API_CONFIG, isApiConfigured } from '@/config/api-config.js'

const SESSION_KEY = 'fh_session'

/** 读本地会话（token + 用户信息）；没有就是 null */
export function getSession() {
  try {
    const v = uni.getStorageSync(SESSION_KEY)
    if (!v) return null
    const o = typeof v === 'string' ? JSON.parse(v) : v
    if (!o || typeof o !== 'object' || !o.token) return null
    return o
  } catch (e) {
    return null
  }
}

export function setSession(session) {
  try {
    if (!session) uni.removeStorageSync(SESSION_KEY)
    else uni.setStorageSync(SESSION_KEY, session)
    return true
  } catch (e) {
    return false
  }
}

/**
 * 发一个请求。
 * @param {string} action  ?action=xxx
 * @param {{method?:string, body?:object, auth?:boolean, timeout?:number}} opt
 * @returns {Promise<{ok:boolean, status:number, data:object|null, error:string}>}
 */
export function apiRequest(action, opt = {}) {
  const method = opt.method || 'GET'
  const timeout = opt.timeout || 20000

  if (!isApiConfigured()) {
    return Promise.resolve({ ok: false, status: 0, data: null, error: 'not_configured' })
  }

  const url = API_CONFIG.baseUrl + (API_CONFIG.baseUrl.includes('?') ? '&' : '?') + 'action=' + encodeURIComponent(action)
  const header = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-App-Key': API_CONFIG.appKey,
  }
  if (opt.auth !== false) {
    const s = getSession()
    if (s && s.token) header.Authorization = 'Bearer ' + s.token
  }

  return new Promise((resolve) => {
    uni.request({
      url,
      method,
      header,
      timeout,
      data: opt.body ? JSON.stringify(opt.body) : undefined,
      success: (res) => {
        const status = Number(res.statusCode) || 0
        const data = res.data && typeof res.data === 'object' ? res.data : null
        if (status >= 200 && status < 300 && data && data.ok) {
          resolve({ ok: true, status, data, error: '' })
          return
        }
        const code = (data && data.error) || (status === 429 ? 'rate_limited' : status ? 'http_' + status : 'network_error')
        resolve({ ok: false, status, data, error: code, retryAfter: Number(res.header && (res.header['Retry-After'] || res.header['retry-after'])) || 0 })
      },
      // ⚠️ 带上 uni 给的具体失败原因（errMsg），并归类成能直接给用户看的错误码：
      //    之前一律 network_error，用户只看到笼统的「网络不通」，
      //    没法区分是域名解析失败、连接超时、证书错误还是被拒绝。
      fail: (err) => {
        const msg = String((err && (err.errMsg || err.message)) || '')
        const low = msg.toLowerCase()
        let code = 'network_error'
        if (/dns|resolve|hostname|域名/.test(low)) code = 'net_dns'
        else if (/timeout|timed out|超时/.test(low)) code = 'net_timeout'
        else if (/ssl|tls|certificate|证书/.test(low)) code = 'net_tls'
        else if (/refused|econnrefused|拒绝|reset/.test(low)) code = 'net_refused'
        resolve({ ok: false, status: 0, data: null, error: code, detail: msg })
      },
    })
  })
}

/** 错误码 → 给用户看的中文（不把服务端原文露出去） */
export function errorText(code) {
  switch (code) {
    case 'not_configured':
      return '云端还没配置（当前仅本地保存）'
    case 'network_error':
      return '网络不通，数据仍在本地'
    case 'net_dns':
      return '域名解析失败（换个网络再试）'
    case 'net_timeout':
      return '连接超时（网络太慢或被拦截）'
    case 'net_tls':
      return '安全连接失败（证书问题）'
    case 'net_refused':
      return '连接被拒绝（服务器没响应）'
    case 'rate_limited':
      return '操作太频繁，稍后再试'
    case 'invalid_app_key':
      return '客户端配置有误（App Key）'
    case 'invalid_credentials':
      return '手机号或密码不对'
    case 'account_exists':
      return '该手机号或用户名已注册'
    case 'invalid_phone':
      return '手机号格式不对'
    case 'invalid_password':
      return '密码长度需 8–64 位'
    case 'invalid_username':
      return '用户名需 2–24 个字符，不能含 < > /'
    case 'unauthorized':
    case 'session_expired':
      return '登录已过期，请重新登录'
    case 'payload_too_large':
      return '数据太大，同步失败'
    case 'server_error':
      return '服务器开小差了，稍后再试'
    default:
      return '同步失败（' + code + '）'
  }
}
