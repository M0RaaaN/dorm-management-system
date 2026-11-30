import { apiGet, apiPut } from './request'

/**
 * 用户 / 登录相关接口（F1 登录 + 守卫 · 页面开发A）
 *
 * 双通道策略（同 dorm.js，实验15 任务5）：
 *  - 开发环境：走 json-server 查询参数过滤（GET /users?username=&password=）
 *  - 生产环境：走 public/mock/users.json 静态全量，前端本地比对（只读演示）
 */
const isDev = import.meta.env.DEV

/**
 * F1 登录校验
 * 返回值三态（调用方据此区分提示文案，对应报告 8.3 异常用例 E01）：
 *  - null ：接口服务不可用（json-server 未启动 / 请求失败，request.js 兜底返回 null）
 *  - []   ：接口正常但凭据错误（用户名或密码不对）
 *  - [user]：校验通过，返回命中的用户对象
 */
export function login(username, password) {
  if (isDev) {
    // json-server 支持多查询参数过滤，命中返回数组、未命中返回空数组
    return apiGet(
      `/users?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`
    )
  }
  // 生产静态 mock 只读全量，再在前端比对账号密码
  return apiGet('mock/users.json').then((list) =>
    list ? list.filter((u) => u.username === username && u.password === password) : null
  )
}

/**
 * F5 修改密码：按 users 表 id 取整条用户记录（校验旧密码用）
 * 生产环境 mock 只读，密码修改仅在开发版有效（线上演示口径同 F4 写操作）
 */
export function getUserById(id) {
  return apiGet(isDev ? `/users/${id}` : `mock/users.json`).then((res) => {
    // 开发环境直接返回对象；生产返回全量数组时再按 id 过滤
    if (isDev || res === null) return res
    return res.find((u) => u.id === id) || null
  })
}

/**
 * F5 修改密码：PUT 更新 users 表（json-server 全量替换，需带完整用户对象）
 */
export function putUser(id, data) {
  return apiPut(`/users/${id}`, data)
}
