/**
 * 云端接口配置（**占位文件，仓库里永远是这个内容**）。
 *
 * 真值由 CI 在构建前用 GitHub Secrets 覆盖写入：
 *   SPORT_API_BASE     → API_CONFIG.baseUrl
 *   SPORT_API_APP_KEY  → API_CONFIG.appKey
 *
 * 为什么 App Key 也要走 Secrets：它是公开客户端标识（会被反编译提取，不是安全边界），
 * 但把它写进公开仓库等于告诉所有人"这就是官方客户端"，扫描器会来刷限流。
 * 真正防线在服务端：限流 + 密码哈希 + 手机号加密。
 *
 * 本地开发时这里是空值 → 同步功能自动降级为「仅本地」，不会报错。
 */

export const API_CONFIG = {
  baseUrl: '',
  appKey: '',
}

export function isApiConfigured() {
  return !!(API_CONFIG.baseUrl && API_CONFIG.appKey)
}
