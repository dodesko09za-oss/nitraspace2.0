export const schools = [
 [1,'Animus'],[2,'Obchodka'],[3,'Cabajská · stavebná'],
 [4,'Cabajská · potravinárska'],[5,'Cintorínska'],[6,'Červeňova'],
 [7,'Veterina'],[8,'GCM'],[9,'Zdravotka'],
 [10,'Fraňa Kráľa'],[11,'Golianka'],[12,'Konzervatórium'],
 [13,'Gastro'],[14,'Nábrežie'],[15,'Polytechnika'],
 [16,'Párovská'],[17,'Piaristi'],[18,'Samova'],
 [19,'Slančíkova · gym'],[20,'Hotelovka'],
 [21,'Slančíkova · potravinárska'],[22,'Športová']
]

export function instagramInvite(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return ''
    const groupInvite = url.hostname === 'ig.me' && /^\/j\/[^/]+/.test(url.pathname)
    const groupChat = ['instagram.com','www.instagram.com'].includes(url.hostname) && /^\/direct\/(?:t|join)\/[^/]+/.test(url.pathname)
    return groupInvite || groupChat ? url.href : ''
  } catch {
    return ''
  }
}
