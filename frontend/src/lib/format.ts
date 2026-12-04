export function formatBytes(n:number) { if (!Number.isFinite(n)) return '—'; const units=['B','KB','MB','GB','TB','PB']; let i=0; while(Math.abs(n)>=1024 && i<units.length-1){n/=1024;i++} return `${n.toFixed(i ? 2 : 0)} ${units[i]}` }
export const formatSpeed=(n:number)=>`${formatBytes(n)}/s`
export function formatDuration(ms:number){const s=Math.max(0,Math.floor(ms/1000)); if(s<60)return `${s}秒`; if(s<3600)return `${Math.floor(s/60)}分${s%60}秒`; if(s<86400)return `${Math.floor(s/3600)}小时${Math.floor(s%3600/60)}分`; return `${Math.floor(s/86400)}天${Math.floor(s%86400/3600)}小时`}
export const formatUnixTime=(sec:number)=>sec ? new Date(sec*1000).toLocaleString('zh-CN') : '—'
export function formatRelative(sec:number){if(!sec)return '—'; const d=sec-Math.floor(Date.now()/1000); return d>=0 ? `${formatDuration(d*1000)}后` : `${formatDuration(-d*1000)}前`}
export function isInfoPseudoNode(name:string,pattern:string){try{return new RegExp(pattern || '(?!)','i').test(name)}catch{return /剩余流量|距离下次|套餐到期|官网|重置|到期|Traffic|Expire|Website/i.test(name)}}

/*
 * Quiet ink rule (DESIGN.md Colors): delay numbers stay neutral; colour is
 * reserved for a real state — dead or timed-out nodes only.
 */
export function delayTone(delay: number, alive?: boolean) {
  if (alive === false || delay <= 0) return 'text-danger'
  return 'text-text'
}

/* Delay freshness, rendered from the sample timestamp (critique F5). */
export function formatAge(time: string) {
  const ts = new Date(time).getTime()
  if (!Number.isFinite(ts)) return ''
  const minutes = Math.round((Date.now() - ts) / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  return `${Math.round(hours / 24)} 天前`
}

/* Chinese labels for Mihomo group types (critique F7). */
export const groupTypeLabels: Record<string, string> = {
  Selector: '手动选择',
  URLTest: '自动测速',
  Fallback: '故障转移',
  LoadBalance: '负载均衡',
}

export const groupTypeHints: Record<string, string> = {
  Selector: '手动点击节点即可切换出口',
  URLTest: '内核定期测速并自动使用最快节点，无需手动切换',
  Fallback: '按优先顺序使用第一个可用节点',
  LoadBalance: '请求在多个节点之间分担',
}
