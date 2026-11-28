import { Activity, Box, FileText, LayoutDashboard, Link2, Settings } from 'lucide-react'

export const navigation = [
  { id: 'overview', path: '/', title: '概览', shortLabel: '概览', description: '查看流量、内存和内核运行状态', icon: LayoutDashboard, mobile: true },
  { id: 'proxies', path: '/proxies', title: '节点代理', shortLabel: '节点', description: '切换代理节点并查看延迟', icon: Box, mobile: true },
  { id: 'connections', path: '/connections', title: '连接审计', shortLabel: '连接', description: '检查活动连接和历史记录', icon: Link2, mobile: true },
  { id: 'providers', path: '/providers', title: '订阅规则', shortLabel: '订阅', description: '管理订阅、规则集和路由规则', icon: Activity, mobile: false },
  { id: 'logs', path: '/logs', title: '运行日志', shortLabel: '日志', description: '查看实时日志和历史记录', icon: FileText, mobile: true },
  { id: 'settings', path: '/settings', title: '内核设置', shortLabel: '设置', description: '管理内核配置和控制台偏好', icon: Settings, mobile: false },
] as const

export const homePath = navigation[0].path
export const loginPath = '/login'
