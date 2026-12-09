import { postUrl } from '../instagram-post.js'
import './instagram-news.css'

export async function renderInstagramNews(db, root) {
  root.innerHTML = '<section class="ig-news"><header><h1>News<span>.</span></h1></header><div class="ig-news-grid"></div><p role="status">Načítavam príspevky…</p><button type="button" hidden>Načítať ďalšie</button></section>'
  const grid = root.querySelector('.ig-news-grid')
  const status = root.querySelector('[role=status]')
  const more = root.querySelector('button')
  let offset = 0
  async function load() {
    more.disabled = true
    try {
      const {data, error} = await db.from('instagram_news').select('kind, post_code, published_at')
        .order('published_at', {ascending:false}).order('post_code').range(offset, offset + 6)
      if (error) throw error
      for (const post of data.slice(0, 6)) {
        const card = document.createElement('figure')
        card.innerHTML = '<div class="ig-post-author"><img src="/nitra-space-logo-optimized.webp" alt=""><strong>Nitra Space</strong></div>'
        const media = document.createElement('div')
        const link = document.createElement('a')
        link.href = postUrl(post)
        const photo = document.createElement('img')
        const src = '/api/instagram-news-photo?' + new URLSearchParams({kind:post.kind, post:post.post_code})
        photo.alt = 'Fotografia príspevku z ' + new Intl.DateTimeFormat('sk-SK', {dateStyle:'long'}).format(new Date(post.published_at))
        photo.loading = grid.childElementCount ? 'lazy' : 'eager'
        photo.decoding = 'async'
        photo.onerror = () => {
          const retry = document.createElement('button')
          retry.textContent = 'Načítať fotku znova'
          retry.onclick = () => { media.replaceChildren(link); photo.src = src }
          media.replaceChildren(retry)
        }
        link.append(photo)
        media.append(link)
        const original = document.createElement('a')
        original.className = 'ig-post-source'
        original.href = link.href
        original.textContent = 'Otvoriť príspevok na Instagrame ↗'
        card.append(media, original)
        photo.src = src
        grid.append(card)
      }
      offset += Math.min(6, data.length)
      more.hidden = data.length <= 6
      more.textContent = 'Načítať ďalšie'
      status.textContent = offset ? '' : 'Zatiaľ tu nie sú žiadne príspevky.'
    } catch {
      status.textContent = 'Príspevky sa nepodarilo načítať.'
      more.hidden = false
      more.textContent = 'Skúsiť znova'
    } finally { more.disabled = false }
  }
  more.onclick = load
  await load()
}
