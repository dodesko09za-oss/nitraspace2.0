import { parsePost, postUrl } from './instagram-post.js'

export function setupNewsAdmin(panel, db) {
  const form = panel.querySelector('form')
  const status = panel.querySelector('[role=status]')
  const list = panel.querySelector('ul')
  async function refresh() {
    const {data, error} = await db.from('instagram_news').select('*').order('published_at', {ascending:false})
    if (error) {status.textContent = 'Zoznam sa nepodarilo načítať.'; return}
    list.replaceChildren(...data.map(post => {
      const li = document.createElement('li')
      const a = document.createElement('a')
      a.href = postUrl(post)
      a.textContent = post.post_code
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      const button = document.createElement('button')
      button.textContent = 'Odstrániť'
      button.onclick = async () => {
        button.disabled = true
        const result = await db.from('instagram_news').delete().eq('post_code',post.post_code).select('post_code').single()
        if (result.error) {status.textContent='Odstránenie sa nepodarilo.';button.disabled=false;return}
        li.remove()
        status.textContent = 'Príspevok bol odstránený z News.'
      }
      li.append(a, ' ', button)
      return li
    }))
  }
  form.onsubmit = async event => {
    event.preventDefault()
    const post = parsePost(form.elements.url.value)
    if (!post) { status.textContent='Vlož priamy odkaz na instagramový príspevok alebo Reel.';return }
    const submit = form.querySelector('button')
    submit.disabled = true
    try {
      const {error} = await db.from('instagram_news').insert(post)
      if (error) {status.textContent=error.code==='23505'?'Tento príspevok už je v News.':'Príspevok sa nepodarilo uložiť.';return}
      form.reset()
      status.textContent='Príspevok bol pridaný.'
      await refresh()
    } finally {submit.disabled=false}
  }
  return refresh
}
