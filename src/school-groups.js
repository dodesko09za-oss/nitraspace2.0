import { html } from './features/shared.js'
import { schools, instagramInvite } from './school-invites.js'
import './school-groups.css'

function schoolCards(invites) {
  return schools.map(([id,name]) => {
    const invite = instagramInvite(invites.get(id))
    return invite
      ? `<a class="school-group-card" href="${html(invite)}" target="_blank" rel="noopener noreferrer"><span><strong>${html(name)}</strong><small>Pridať sa na Instagrame</small></span><span aria-hidden="true">↗</span></a>`
      : `<div class="school-group-card is-unavailable"><span><strong>${html(name)}</strong><small>Pozvánka zatiaľ nie je dostupná</small></span></div>`
  }).join('')
}

export function schoolGroupsPage() {
  return `<section class="page school-groups" aria-labelledby="school-groups-title">
    <div class="school-groups-heading">
      <h1 id="school-groups-title">Školské <span>skupiny</span></h1>
      <p>Pozvánky do školských skupín na Instagrame.</p>
    </div>
    <p role="status" data-school-status>Načítavam pozvánky…</p>
    <div class="school-groups-grid"></div>
  </section>`
}

export async function mountSchoolGroups(client) {
  const root = document.querySelector('.school-groups')
  if (!root) return
  const status = root.querySelector('[data-school-status]')
  try {
    if (!client) throw Error('Chýba databázové pripojenie.')
    const {data,error} = await client.from('school_instagram_invites').select('school_id,invite_url')
    if (error) throw error
    if (!root.isConnected) return
    root.querySelector('.school-groups-grid').innerHTML = schoolCards(new Map(data.map(row => [row.school_id,row.invite_url])))
    status.hidden = true
  } catch {
    if (!root.isConnected) return
    root.querySelector('.school-groups-grid').innerHTML = schoolCards(new Map())
    status.textContent = 'Pozvánky sa nepodarilo načítať. Obnov stránku a skús znova.'
  }
}
