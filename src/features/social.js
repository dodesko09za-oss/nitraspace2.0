import {db,state,content,notice,requireUser,navigate,onCleanup,signOut} from './runtime.js'
import {html,httpsUrl,field} from './shared.js'
import {getClerk,syncClerkSessionToSupabase} from './clerk-auth.js'
import './auth.css'
import './account-settings.css'
const avatar=p=>p.avatar_path?`<img class="profile-avatar" src="${html(httpsUrl(db.storage.from('avatars').getPublicUrl(p.avatar_path).data.publicUrl))}" alt="" loading="lazy" width="64" height="64">`:`<span class="profile-avatar">${html((p.display_name||p.username||'N')[0])}</span>`
let onlineIds=new Set()
let showOnlineOnly=false
export async function renderSocial(path){
  if(path==='/account')return account()
  if(path.startsWith('/people'))return people(path)
  if(path.startsWith('/messages/'))return conversation(path.slice(10))
  return inbox()
}
async function people(path){
  const generation=state.generation
  const username=path.split('/')[2]||null
  if(username)return profileDetail(decodeURIComponent(username))
  if(state.user){const [setup,photos]=await Promise.all([db.from('matching_profiles').select('matching_enabled,intro').eq('user_id',state.user.id).maybeSingle(),db.from('matching_photos').select('id',{count:'exact',head:true}).eq('user_id',state.user.id)]);if(!setup.data?.matching_enabled||!setup.data?.intro||!photos.count)return matchingOnboarding()}
  let items=[];let more=false
  let interest=''
  let activeIndex=0
  const paint=()=>{
    const visible=items.filter(p=>!showOnlineOnly||(p.show_online&&onlineIds.has(p.id)))
    if(activeIndex>=visible.length)activeIndex=0
    const p=visible[activeIndex]
    const tags=p?.people_interests||[]
    const score=p?Math.min(96,72+((p.username||'').length*3+tags.length*5)%25):0
    content(`<section class="matching-page matching-flow"><header class="matching-heading"><div><span>NITRA SPACE / MATCHING</span><h1>Jeden profil.<br><i>Jedno rozhodnutie.</i></h1></div><p>Prezri si človeka, jeho vibe a záujmy. Preskoč ho, otvor celý profil alebo pošli žiadosť o zoznámenie.</p></header><div class="matching-toolbar"><button data-online aria-pressed="${showOnlineOnly}"><i></i> ONLINE</button><label><span>HĽADAŤ PODĽA ZÁUJMU</span><input data-interest placeholder="hudba, šport, foto…" value="${html(interest)}" aria-label="Filtrovať podľa záujmu"></label><button data-filter>NÁJSŤ</button><a href="/account" data-route>MÔJ PROFIL ↗</a></div>${p?`<div class="matching-stage"><div class="matching-stack" aria-hidden="true"></div><article class="match-focus"><a class="match-focus-visual" href="/people/${html(p.username)}" data-route>${p.match_photo_url?`<img class="profile-avatar" src="${html(p.match_photo_url)}" alt="${html(p.display_name||p.username)}" loading="eager">`:avatar(p)}<span class="match-focus-shade"></span><div class="match-focus-top"><span>${String(activeIndex+1).padStart(2,'0')} / ${String(visible.length).padStart(2,'0')}</span><b>${p.show_online&&onlineIds.has(p.id)?'<i></i> TERAZ ONLINE':'NITRA'}</b></div><div class="match-focus-name"><small>@${html(p.username)}</small><h2>${html(p.display_name||p.username)}${p.is_verified?' <em aria-label="Overený účet">✓</em>':''}<b>${p.age}</b></h2></div></a><div class="match-focus-info"><div class="match-score"><strong>${score}%</strong><span>VIBE<br>ZHODA</span></div><div class="match-focus-bio"><span>O MNE</span><p>${html(p.status||p.bio||'Som otvorený/á novým ľuďom a dobrým rozhovorom.')}</p></div><div class="match-focus-tags"><span>ZÁUJMY</span><div class="interest-tags">${tags.slice(0,5).map(t=>`<b>${html(t)}</b>`).join('')||'<b>nové kontakty</b>'}</div></div><div class="match-safety">Presnú polohu ani dátum narodenia nezobrazujeme.</div><div class="match-decision"><button class="match-skip" data-skip aria-label="Preskočiť profil">×<span>PRESKOČIŤ</span></button><a href="/people/${html(p.username)}" data-route><span>PROFIL</span>↗</a><button class="match-like" data-talk="${p.id}">♡<span>SPOZNAŤ</span></button></div></div></article></div>`:'<section class="matching-empty"><span>00</span><h2>Zatiaľ ticho.</h2><p>Zmeň filter alebo si nastav viditeľnosť profilu.</p><a href="/account" data-route>NASTAVIŤ PROFIL →</a></section>'}${more?'<button class="load-more matching-more">NAČÍTAŤ ĎALŠIE PROFILY →</button>':''}</section>`)
    document.querySelector('[data-online]').onclick=()=>{showOnlineOnly=!showOnlineOnly;paint()}
    document.querySelector('[data-filter]').onclick=()=>{interest=document.querySelector('[data-interest]').value.trim();items=[];load().catch(()=>notice('Filtrovanie zlyhalo.'))}
    document.querySelector('[data-skip]')?.addEventListener('click',()=>{activeIndex=(activeIndex+1)%visible.length;paint()})
    document.querySelector('.load-more')?.addEventListener('click',e=>{e.currentTarget.disabled=true;load().catch(()=>notice('Načítanie zlyhalo.'))})
    document.querySelectorAll('[data-talk]').forEach(button=>button.onclick=()=>requestTalk(button))
    document.querySelectorAll('.person').forEach(card=>{const link=card.querySelector('a[href^="/people/"]');if(!link)return;card.classList.add('person-clickable');card.tabIndex=0;card.setAttribute('role','link');card.onclick=event=>{if(event.target.closest('a,button'))return;navigate(link.getAttribute('href'))};card.onkeydown=event=>{if((event.key==='Enter'||event.key===' ')&&!event.target.closest('a,button')){event.preventDefault();navigate(link.getAttribute('href'))}}})
  }
  const load=async()=>{const {data,error}=await db.rpc('nitra_community_people',{p_after:items.at(-1)?.username||'',p_username:username,p_interest:interest});if(error)throw error;if(generation!==state.generation)return;const ids=data.map(p=>p.id);if(state.user&&ids.length){const photoRows=await db.from('matching_photos').select('user_id,storage_path,position').in('user_id',ids).eq('position',1);if(!photoRows.error&&photoRows.data?.length){const signed=await db.storage.from('matching-photos').createSignedUrls(photoRows.data.map(row=>row.storage_path),600);signed.data?.forEach((entry,index)=>{const person=data.find(p=>p.id===photoRows.data[index].user_id);if(person&&entry.signedUrl)person.match_photo_url=httpsUrl(entry.signedUrl)})}}items.push(...data);more=data.length===20;paint()}
  await load()
  const channel=db.channel('community-people-online').on('presence',{event:'sync'},()=>{onlineIds=new Set(Object.values(channel.presenceState()).flat().map(p=>p.user_id));if(generation===state.generation&&document.activeElement?.tagName!=='INPUT')paint()}).subscribe()
  onCleanup(()=>db.removeChannel(channel))
}
export async function matchingOnboarding(){
  const [profileResult,matchingResult,photosResult,interestsResult,chosenResult]=await Promise.all([db.from('profiles').select('display_name,username').eq('id',state.user.id).single(),db.from('matching_profiles').select('intro').eq('user_id',state.user.id).maybeSingle(),db.from('matching_photos').select('id,storage_path,position').eq('user_id',state.user.id).order('position'),db.from('interests').select('id,display_name').order('sort_order'),db.from('matching_profile_interests').select('interest_id').eq('user_id',state.user.id)])
  const profile=profileResult.data||{},matching=matchingResult.data||{intro:''},photos=photosResult.data||[],chosen=new Set((chosenResult.data||[]).map(row=>row.interest_id));let urls={}
  if(photos.length){const signed=await db.storage.from('matching-photos').createSignedUrls(photos.map(photo=>photo.storage_path),600);signed.data?.forEach((entry,index)=>{if(entry.signedUrl)urls[photos[index].position]=httpsUrl(entry.signedUrl)})}
  content(`<section class="matching-onboarding"><header><span>NITRA SPACE / TVOJ MATCHING PROFIL</span><b data-wizard-progress>01 — 03</b></header><div class="matching-onboarding-grid"><aside><span>VITAJ, ${html((profile.display_name||profile.username||'TY').toUpperCase())}</span><h1>Najprv ukáž,<br><i>kto si.</i></h1><p>Tri krátke kroky. Ty rozhoduješ, čo ostatní uvidia. Presnú polohu ani dátum narodenia nikdy nezverejníme.</p><ol><li class="active">Tvoj vibe</li><li>O tebe</li><li>Tvoje fotky</li></ol></aside><form data-matching-wizard><section class="wizard-step active" data-step="0"><small>KROK 01</small><h2>Čo ťa baví?</h2><p>Vyber aspoň 2 a najviac 8 záujmov. Podľa nich ti budeme ukazovať vhodnejšie profily.</p><fieldset class="matching-interest-picker">${(interestsResult.data||[]).map(item=>`<label><input type="checkbox" name="match_interest" value="${html(item.id)}" ${chosen.has(item.id)?'checked':''}><span>${html(item.display_name)}</span></label>`).join('')}</fieldset><button type="button" data-wizard-next>POKRAČOVAŤ →</button></section><section class="wizard-step" data-step="1"><small>KROK 02</small><h2>Povedz niečo o sebe.</h2><p>Jedna konkrétna veta funguje lepšie než všeobecný popis.</p><label>MOJE PREDSTAVENIE<textarea name="intro" maxlength="300" placeholder="Napríklad: Hudba, večerné prechádzky a dobrá káva…">${html(matching.intro)}</textarea><b data-intro-count>${matching.intro.length}/300</b></label><div class="wizard-actions"><button type="button" data-wizard-back>← SPÄŤ</button><button type="button" data-wizard-next>POKRAČOVAŤ →</button></div></section><section class="wizard-step" data-step="2"><small>KROK 03</small><h2>Vyber svoje fotky.</h2><p>Prvá je hlavná. Pridaj jasný portrét; ďalšie môžu ukázať postavu, aktivitu alebo tvoj štýl.</p><div class="wizard-photo-grid">${[1,2,3].map(position=>`<label class="wizard-photo ${urls[position]?'filled':''}" data-wizard-photo-slot="${position}">${urls[position]?`<img src="${html(urls[position])}" alt="Fotografia ${position}">`:`<strong>${position===1?'01':'0'+position}</strong><span>${position===1?'HLAVNÁ FOTKA':'PRIDAŤ FOTKU'}</span>`}<input type="file" accept="image/jpeg,image/png,image/webp" data-wizard-photo="${position}"></label>`).join('')}</div><small class="wizard-photo-tip">Automaticky orežeme na 4:5. JPG, PNG alebo WebP.</small><div class="wizard-actions"><button type="button" data-wizard-back>← SPÄŤ</button><button type="submit">DOKONČIŤ A ZAPNÚŤ MATCHING →</button></div></section></form></div></section>`)
  const form=document.querySelector('[data-matching-wizard]'),steps=[...form.querySelectorAll('.wizard-step')],nav=[...document.querySelectorAll('.matching-onboarding aside li')];let step=0,currentPhotos=[...photos]
  const show=index=>{step=index;steps.forEach((el,i)=>el.classList.toggle('active',i===step));nav.forEach((el,i)=>el.classList.toggle('active',i===step));document.querySelector('[data-wizard-progress]').textContent=`0${step+1} — 03`;scrollTo({top:0,behavior:'smooth'})}
  form.querySelectorAll('[data-wizard-next]').forEach(button=>button.onclick=()=>{if(step===0){const count=form.querySelectorAll('[name="match_interest"]:checked').length;if(count<2||count>8){notice('Vyber 2 až 8 záujmov.');return}}if(step===1&&form.intro.value.trim().length<20){notice('Napíš o sebe aspoň 20 znakov.');return}show(Math.min(2,step+1))})
  form.querySelectorAll('[data-wizard-back]').forEach(button=>button.onclick=()=>show(Math.max(0,step-1)))
  form.intro.oninput=()=>document.querySelector('[data-intro-count]').textContent=`${form.intro.value.length}/300`
  form.querySelectorAll('[data-wizard-photo]').forEach(input=>input.onchange=async()=>{const file=input.files?.[0];if(!file)return;const position=Number(input.dataset.wizardPhoto);try{input.disabled=true;notice('Fotku spracúvame…');const blob=await matchingImage(file),path=`${state.user.id}/${position}.jpg`;const upload=await db.storage.from('matching-photos').upload(path,blob,{contentType:'image/jpeg',upsert:true});if(upload.error)throw upload.error;if(!currentPhotos.some(photo=>photo.position===position)){const inserted=await db.from('matching_photos').insert({user_id:state.user.id,storage_path:path,position}).select().single();if(inserted.error)throw inserted.error;currentPhotos.push(inserted.data)}const url=URL.createObjectURL(blob),slot=document.querySelector(`[data-wizard-photo-slot="${position}"]`);slot.classList.add('filled');slot.querySelector('img')?.remove();slot.insertAdjacentHTML('afterbegin',`<img src="${url}" alt="Fotografia ${position}">`);notice('Fotka je pripravená.');input.disabled=false}catch(error){notice(error.message||'Fotku sa nepodarilo uložiť.');input.disabled=false}})
  form.onsubmit=async event=>{event.preventDefault();if(!currentPhotos.some(photo=>photo.position===1)){notice('Najprv pridaj hlavnú fotografiu.');return}const selected=[...form.querySelectorAll('[name="match_interest"]:checked')].map(input=>input.value),button=form.querySelector('[type="submit"]');button.disabled=true;const saved=await db.rpc('save_matching_profile',{p_enabled:true,p_intro:form.intro.value.trim(),p_interest_ids:selected});if(saved.error){notice(saved.error.message);button.disabled=false;return}notice('Profil je pripravený. Vitaj v matchingu!');navigate('/people')}
}
async function profileDetail(username){
  const generation=state.generation
  const result=await db.rpc('nitra_community_people',{p_after:'',p_username:username,p_interest:''})
  if(result.error)throw result.error
  const person=result.data?.[0]
  if(!person){content('<section class="empty"><h1>Profil nie je dostupný.</h1><p>Môže byť súkromný, zablokovaný alebo odstránený.</p><a href="/people" data-route>← Späť na ľudí</a></section>');return}
  const [matching,photos]=await Promise.all([
    db.from('matching_profiles').select('intro,matching_enabled').eq('user_id',person.id).maybeSingle(),
    db.from('matching_photos').select('storage_path,position').eq('user_id',person.id).order('position',{ascending:true}).limit(3)
  ])
  if(generation!==state.generation)return
  let photoUrls=[]
  if(!photos.error&&photos.data?.length){const signed=await db.storage.from('matching-photos').createSignedUrls(photos.data.map(photo=>photo.storage_path),300);if(!signed.error)photoUrls=signed.data.map(item=>httpsUrl(item.signedUrl)).filter(Boolean)}
  const mainVisual=photoUrls.length?`<div class="public-profile-gallery">${photoUrls.map((url,index)=>`<img src="${html(url)}" alt="${html(person.display_name||person.username)} — fotografia ${index+1}" ${index?'loading="lazy"':''}>`).join('')}</div>`:`<div class="public-profile-fallback">${avatar(person)}</div>`
  content(`<article class="public-profile"><a class="public-profile-back" href="/people" data-route>← Späť na matching</a><div class="public-profile-card">${mainVisual}<div class="public-profile-copy"><span>MATCHING PROFIL</span><h1>${html(person.display_name||person.username)}${person.is_verified?' <i aria-label="Overený účet">✓</i>':''}, ${person.age}</h1><p class="public-profile-handle">@${html(person.username)}${person.show_online&&onlineIds.has(person.id)?' · online':''}</p><p class="public-profile-intro">${html(matching.data?.intro||person.status||person.bio||'Zatiaľ bez popisu.')}</p><div class="interest-tags">${(person.people_interests||[]).map(tag=>`<span>${html(tag)}</span>`).join('')}</div><div class="public-profile-actions"><button data-profile-talk="${person.id}">SPOZNAŤ →</button>${state.user&&state.user.id!==person.id?`<button data-profile-block="${person.id}">Blokovať</button>`:''}</div><small>Presnú polohu ani dátum narodenia nezobrazujeme.</small></div></div></article>`)
  const talkButton=document.querySelector('[data-profile-talk]');if(state.user?.id===person.id){talkButton.textContent='UPRAVIŤ PROFIL →';talkButton.onclick=()=>navigate('/account')}else talkButton?.addEventListener('click',event=>requestTalk(event.currentTarget))
  document.querySelector('[data-profile-block]')?.addEventListener('click',async event=>{if(!confirm('Zablokovať tento účet?'))return;event.currentTarget.disabled=true;const blocked=await db.from('blocks').insert({blocker_id:state.user.id,blocked_id:event.currentTarget.dataset.profileBlock});if(blocked.error){notice(blocked.error.message);event.currentTarget.disabled=false}else navigate('/people')})
}
async function requestTalk(button){
  if(!await requireUser())return
  button.disabled=true;const target=button.dataset.profileTalk||button.dataset.talk;const {data,error}=await db.rpc('matching_decide',{p_target:target,p_like:true})
  if(error){notice(error.message);button.disabled=false;return}
  if(data==='match'){const conversation=await db.rpc('get_or_create_dm',{p_other_user_id:target});if(conversation.error)notice(conversation.error.message);else navigate(`/messages/${conversation.data}`);return}
  button.textContent='Záujem uložený';notice('Tvoj záujem je súkromný. Rozhovor sa otvorí až po vzájomnom lajku.')
}
async function matchingImage(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)throw new Error('Použi JPG, PNG alebo WebP do 12 MB.')
  const bitmap=await createImageBitmap(file),ratio=4/5
  let sx=0,sy=0,sw=bitmap.width,sh=bitmap.height
  if(sw/sh>ratio){sw=Math.round(sh*ratio);sx=Math.round((bitmap.width-sw)/2)}else{sh=Math.round(sw/ratio);sy=Math.round((bitmap.height-sh)/2)}
  const canvas=document.createElement('canvas');canvas.width=960;canvas.height=1200
  canvas.getContext('2d').drawImage(bitmap,sx,sy,sw,sh,0,0,960,1200);bitmap.close()
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.86))
  if(!blob)throw new Error('Fotku sa nepodarilo spracovať.')
  return blob
}

function accountSettings(profile, blocked, user, admin) {
  const displayName=profile.display_name||profile.username||'Tvoj profil'
  const interests=(profile.people_interests||[]).join(', ')
  const blockedRows=(blocked.data||[]).map(person=>`
    <li><span>${html(person.display_name||person.username)}</span><button type="button" data-unblock="${html(person.id||person.blocked_id)}">Odblokovať</button></li>
  `).join('')
  return `
    <div class="ns-account">
      <header class="ns-account-header">
        <div><h1>Môj účet</h1><p>Profil a nastavenia</p></div>
        <div class="ns-account-identity">${avatar(profile)}<div><strong>${html(displayName)}</strong>
          ${profile.username?`<span>@${html(profile.username)}</span>`:''}</div></div>
      </header>
      <div class="ns-account-grid">
        <form class="ns-account-card" data-profile aria-labelledby="ns-profile-title">
          <div class="ns-account-card-heading">
            <h2 id="ns-profile-title">Verejný profil</h2>
            <p>Údaje, ktoré môžu vidieť ostatní.</p>
          </div>
          <div class="ns-account-fields">
            ${field('display_name','Meno',profile.display_name)}
            ${field('username','Používateľské meno',profile.username)}
            <label class="ns-account-wide">O mne<textarea name="bio" rows="3" maxlength="500">${html(profile.bio)}</textarea></label>
            <div class="ns-account-wide">${field('interests','Záujmy',interests)}<p class="ns-field-hint">Jednotlivé záujmy oddeľ čiarkou.</p></div>
          </div>
          <label class="ns-visibility">
            <input type="checkbox" name="discoverable" ${profile.discoverable?'checked':''}>
            <span><strong>Zobraziť ma medzi ľuďmi</strong><small>Profil sa môže objaviť v sekcii Ľudia.</small></span>
          </label>
          <div class="ns-account-save"><button type="submit">Uložiť zmeny</button></div>
        </form>
        <aside class="ns-account-side" aria-label="Nastavenia účtu">
          <section class="ns-account-card" aria-labelledby="ns-account-access">
            <h2 id="ns-account-access">Prihlásenie</h2>
            <div class="ns-account-email"><span>E-mail účtu</span><strong>${html(user.email||'Prihlásený účet')}</strong></div>
            ${admin?'<a class="ns-account-link" href="/admin/news" data-route>Redakčný admin <span aria-hidden="true">↗</span></a>':''}
            <button type="button" class="ns-account-logout" data-logout>Odhlásiť sa <span aria-hidden="true">→</span></button>
          </section>
          <section class="ns-account-card" aria-labelledby="ns-account-privacy">
            <h2 id="ns-account-privacy">Súkromie</h2>
            <a class="ns-account-link" href="/sukromie.html">Ochrana osobných údajov <span aria-hidden="true">↗</span></a>
            <div class="ns-account-blocked">
              <h3>Blokované účty</h3>
              ${blocked.error?'<p>Zoznam sa nepodarilo načítať.</p>':blockedRows?`<ul>${blockedRows}</ul>`:'<p>Nemáš žiadne blokované účty.</p>'}
            </div>
          </section>
          <details class="ns-account-card ns-account-danger">
            <summary>Vymazanie účtu <span aria-hidden="true">⌄</span></summary>
            <p>Profil aj prístup k účtu sa odstránia natrvalo.</p>
            <button type="button" data-delete-account>Vymazať účet</button>
          </details>
        </aside>
      </div>
    </div>`
}

async function account(){
  if(state.needsProfile){document.querySelector('#chrome-app')?.classList.add('account-auth-open');return clerkProfileForm()}
  const returnTo=new URLSearchParams(location.search).get('return_to')
  if(state.user&&(['/random','/social.html?admin=1'].includes(returnTo)||/^\/unreleased-tells(?:\/\d{1,15})?\/?$/.test(returnTo||''))){window.location.replace(returnTo);return}
  if(!state.user&&state.clerkUser){
    authWindow('NITRA SPACE / ÚČET',`<div class="auth-heading"><h2>Už máš otvorenú reláciu.</h2><p>Clerk má aktívnu reláciu pre <strong>${html(state.clerkUser.primaryEmailAddress?.emailAddress||'existujúci účet')}</strong>.</p></div><p class="auth-message error" role="alert">${state.clerkError?html(authError(state.clerkError)):''}</p><button class="auth-submit" type="button" data-switch-account>Použiť iný e-mail</button>`)
    document.querySelector('[data-switch-account]').onclick=event=>{
      event.currentTarget.disabled=true
      void signOut(`/account${location.search}#signup`)
    }
    return
  }
  if(!state.user){document.querySelector('#chrome-app')?.classList.add('account-auth-open');return authForm(/#signup(?:\/|$)/i.test(location.hash))}
  document.querySelector('#chrome-app')?.classList.remove('account-auth-open')
  const [profileResult,blocked]=await Promise.all([
    db.from('profiles').select('id,username,display_name,bio,avatar_path,discoverable,people_interests').eq('id',state.user.id).single(),
    db.rpc('list_blocked_accounts')
  ])
  if(profileResult.error)throw profileResult.error
  const p=profileResult.data
  content(accountSettings(p,blocked,state.user,state.admin))
  const form=document.querySelector('[data-profile]');form.onsubmit=async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(form));const result=await db.from('profiles').update({display_name:v.display_name.trim(),username:v.username.trim().toLowerCase(),bio:v.bio,people_interests:v.interests.split(',').map(t=>t.trim()).filter(Boolean).slice(0,8),discoverable:form.discoverable.checked}).eq('id',state.user.id);if(result.error)notice(result.error.message);else{window.dispatchEvent(new Event('community-privacy-change'));notice('Nastavenia uložené.')}}
  document.querySelector('[data-logout]').onclick=signOut
  document.querySelector('[data-delete-account]').onclick=async e=>{
    const phrase=prompt('Táto akcia je trvalá. Pre potvrdenie napíš VYMAZAŤ.')
    if(phrase!=='VYMAZAŤ')return
    const button=e.currentTarget
    button.disabled=true
    try{
      const clerk=state.user.app_metadata?.auth_provider==='clerk'?await getClerk():null
      const clerkToken=await clerk?.session?.getToken()
      const {error}=await db.functions.invoke('delete-account',{body:{clerkToken}})
      if(error)throw error
      await signOut()
    }catch{
      notice('Vymazanie účtu sa nedokončilo. Skús to znova.')
    }finally{
      button.disabled=false
    }
  }
  document.querySelectorAll('[data-unblock]').forEach(b=>b.onclick=async()=>{const {error}=await db.rpc('unblock_user',{p_blocked:b.dataset.unblock});if(error)notice(error.message);else account()})
}
let authFlowMode='signin'
const authError=error=>{
 const detail=typeof error==='string'?error:error?.errors?.map(item=>item.longMessage||item.message).filter(Boolean).join(' ')||error?.longMessage||error?.message||''
 if(error?.code==='session_exists'||error?.errors?.some(item=>item.code==='session_exists'))return 'V tomto prehliadači už máš otvorenú reláciu. Obnov stránku a vyber Použiť iný e-mail.'
 if(detail.startsWith('Clerk nastavenie vo Verceli:'))return detail
 if(/(?:sk|pk)_(?:test|live)_|CLERK_SECRET_KEY|publishableKey/i.test(detail))return 'Prihlasovanie sa nepodarilo načítať. Skús obnoviť stránku alebo to chvíľu počkaj.'
 return detail||'Prihlásenie sa nepodarilo.'
}
const throwClerkError=result=>{if(result?.error)throw result.error}
function authWindow(label,body){
 document.querySelector('#chrome-app')?.classList.add('account-auth-open')
 content(`<section class="auth-window">
  <div class="auth-content"><img class="auth-wordmark" src="/nitra-space-logo-optimized.webp" alt="Nitra Space"><div class="auth-content-top"><span>${html(label)}</span><span class="auth-secure"><i></i> ZABEZPEČENÉ PRIHLÁSENIE</span></div>${body}</div>
 </section>`)
}
function wirePasswordToggles(root=document){
 root.querySelectorAll('[data-password-toggle]').forEach(button=>button.onclick=()=>{
  const input=button.parentElement?.querySelector('input[type="password"],input[type="text"]')
  if(!input)return
  const show=input.type==='password';input.type=show?'text':'password';button.innerHTML=passwordToggleIcon(show);button.setAttribute('aria-label',show?'Skryť heslo':'Zobraziť heslo')
 })
}
const passwordToggleIcon=show=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${show?'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z':'m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.8 5.2A11 11 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.1 2.8M6.2 6.2C3.6 7.8 2 12 2 12s3.6 7 10 7a11 11 0 0 0 2.2-.2'}"/></svg>`
function profileValues(form){
 const values=Object.fromEntries(new FormData(form))
 const username=String(values.username||'').trim().toLowerCase(),birth_date=String(values.birth_date||'')
 if(!/^(?=.*[a-z])[a-z0-9_]{4,24}$/.test(username))throw new Error('Používateľské meno musí mať 4 až 24 znakov, aspoň jedno písmeno a môže obsahovať malé písmená, číslice a podčiarkovníky.')
 const name=username
 const birth=new Date(`${birth_date}T00:00:00`),cutoff=new Date();cutoff.setFullYear(cutoff.getFullYear()-16)
 if(!birth_date||Number.isNaN(birth.getTime())||birth>cutoff)throw new Error('Komunitný účet je dostupný od 16 rokov.')
 return {display_name:name,username,birth_date}
}
async function finishClerkLogin(profile=null){
 const returnTo=new URLSearchParams(location.search).get('return_to')
 const linked=await syncClerkSessionToSupabase(db,profile)
 if(!linked.user&&!linked.profileRequired)throw new Error('Reláciu sa nepodarilo otvoriť. Skús sa prihlásiť znova.')
 state.needsProfile=linked.profileRequired;state.clerkUser=linked.clerkUser||state.clerkUser;state.clerkError=null;state.user=linked.user;state.admin=false
 window.dispatchEvent(new Event('nitra-auth-change'))
 if(linked.profileRequired){await account();return}
 if((['/random','/social.html?admin=1'].includes(returnTo)||/^\/unreleased-tells(?:\/\d{1,15})?\/?$/.test(returnTo||''))){window.location.assign(returnTo);return}
 history.replaceState(null,'',location.pathname)
 notice('Prihlásenie úspešné.')
 await account()
}
function authForm(signup=false){
 authFlowMode=signup?'signup':'signin'
 const isConfigured=Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY)
 authWindow('NITRA SPACE / ÚČET',`<div class="auth-heading"><span class="auth-kicker">SVOJE MIESTO V NITRE</span><h2>${signup?'Vytvor si účet.':'Vitaj späť.'}</h2><p>${signup?'Vytvor si účet a buď súčasťou Nitra Space.':'Prihlás sa a pokračuj tam, kde si skončil.'}</p></div>
  <div class="auth-tabs" role="tablist" aria-label="Typ účtu"><button type="button" role="tab" aria-selected="${!signup}" class="${signup?'':'active'}" data-auth-switch="signin">Prihlásenie</button><button type="button" role="tab" aria-selected="${signup}" class="${signup?'active':''}" data-auth-switch="signup">Nový účet</button></div>
   ${state.clerkError?`<p class="auth-message error" role="alert">${html(authError(state.clerkError))}</p>`:!isConfigured?'<p class="auth-message error" role="alert">Chýba VITE_CLERK_PUBLISHABLE_KEY. Pridaj Clerk Publishable Key do lokálneho .env a reštartuj Vite.</p>':''}
  <form class="auth-fields" data-clerk-auth>${signup?`<label>Používateľské meno<input name="username" required minlength="4" maxlength="24" pattern="(?=.*[A-Za-z])[A-Za-z0-9_]{4,24}" autocomplete="username" autocapitalize="none" spellcheck="false" aria-describedby="username-hint"><span class="auth-hint" id="username-hint">4 až 24 znakov, aspoň jedno písmeno bez diakritiky. Povolené sú aj čísla a podčiarkovník.</span></label><label>Dátum narodenia <span class="auth-hint">Účet je dostupný od 16 rokov</span><input name="birth_date" type="date" required autocomplete="bday"></label>`:''}${signup?'<label>E-mail<input name="email" type="email" required autocomplete="email" placeholder="ty@email.sk"></label>':'<label>E-mail alebo používateľské meno<input name="identifier" type="text" required autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="E-mail alebo používateľské meno"></label>'}<label class="auth-password-label"><span>Heslo</span>${signup?'':`<button type="button" class="auth-text-button" data-reset-password>Zabudol si heslo?</button>`}<span class="auth-password-wrap"><input name="password" type="password" required minlength="8" autocomplete="${signup?'new-password':'current-password'}" placeholder="${signup?'Aspoň 8 znakov':'Tvoje heslo'}"><button type="button" data-password-toggle aria-label="Zobraziť heslo">${passwordToggleIcon(false)}</button></span></label><p class="auth-message error" data-auth-message role="alert" aria-live="polite"></p><button class="auth-submit" type="submit" ${isConfigured?'':'disabled'}>${signup?'Vytvoriť účet':'Prihlásiť sa'} <span aria-hidden="true">↗</span></button></form>
  <p class="auth-footnote">Zabezpečené prihlásenie cez Clerk · <a href="/sukromie.html">Ochrana osobných údajov</a></p>`)
 document.querySelectorAll('[data-auth-switch]').forEach(button=>button.onclick=()=>navigate('/account'+location.search+(button.dataset.authSwitch==='signup'?'#signup':'')))
 const form=document.querySelector('[data-clerk-auth]'),message=form.querySelector('[data-auth-message]'),submit=form.querySelector('[type=submit]')
 const identifierField=form.elements[signup?'email':'identifier']
 const pendingEmail=sessionStorage.getItem('nitra-switch-email')
 if(pendingEmail){sessionStorage.removeItem('nitra-switch-email');identifierField.value=pendingEmail}
 wirePasswordToggles(form)
 form.onsubmit=async event=>{
  event.preventDefault();submit.disabled=true;message.textContent=''
  try{
   const values=Object.fromEntries(new FormData(form)),clerk=await getClerk()
   if(clerk.session){
    message.textContent='V prehliadači zostala aktívna relácia. Ukonči ju, aby si mohol pokračovať s týmto účtom.'
    const switchAccount=document.createElement('button')
    switchAccount.type='button'
    switchAccount.className='auth-text-button'
    switchAccount.textContent='Odhlásiť starú reláciu a pokračovať'
    message.after(switchAccount)
    switchAccount.onclick=async ()=>{
     switchAccount.disabled=true
     try{
      sessionStorage.setItem('nitra-switch-email',form.elements.email.value.trim())
      await clerk.signOut({redirectUrl:window.location.href})
     }catch(error){
      sessionStorage.removeItem('nitra-switch-email')
      message.textContent=authError(error)
      switchAccount.disabled=false
     }
    }
    return
   }
   if(signup){
     const profile=profileValues(form),flow=clerk.client.signUp.__internal_future
     // Nitra Space owns its username in profile metadata. Passing `username` as
     // a Clerk field makes signup fail when the Clerk instance has that field
     // disabled; `unsafeMetadata` is the supported custom-field path instead.
     throwClerkError(await flow.password({emailAddress:values.email.trim(),password:values.password,unsafeMetadata:{nitra_profile:profile}}))
    if(flow.missingFields?.includes('username')) throwClerkError(await flow.update({username:profile.username}))
    throwClerkError(await flow.verifications.sendEmailCode())
    verificationForm('Potvrď svoj e-mail.',values.email,async code=>{
     throwClerkError(await flow.verifications.verifyEmailCode({code}))
      if(flow.status!=='complete'){const missing=(flow.missingFields||[]).map(field=>({username:'používateľské meno',email_address:'e-mail',password:'heslo',first_name:'meno',last_name:'priezvisko'}[field]||field)).join(', ');throw new Error(missing?`Clerk ešte vyžaduje: ${missing}.`:'Clerk ešte potrebuje ďalší krok prihlásenia.')}
     throwClerkError(await flow.finalize())
     await finishClerkLogin(profile)
    })
   }else{
    const flow=clerk.client.signIn.__internal_future
    const identifier=values.identifier.trim()
    throwClerkError(await flow.password({identifier,password:values.password}))
    if(flow.status==='needs_second_factor'||flow.status==='needs_client_trust'){
     const emailFactor=flow.supportedSecondFactors?.some(factor=>factor.strategy==='email_code')
     if(!emailFactor)throw new Error('Účet vyžaduje ďalšie overenie. Zapni v Clerk overenie e-mailovým kódom alebo použi Clerk prihlasovaciu stránku.')
     throwClerkError(await flow.mfa.sendEmailCode())
     verificationForm('Zadaj overovací kód.',identifier.includes('@')?identifier:null,async code=>{throwClerkError(await flow.mfa.verifyEmailCode({code}));if(flow.status!=='complete')throw new Error('Overenie ešte nie je dokončené.');throwClerkError(await flow.finalize());await finishClerkLogin()})
    }else if(flow.status==='complete'){throwClerkError(await flow.finalize());await finishClerkLogin()}
    else throw new Error('Clerk nedokončil prihlásenie. Skontroluj nastavenie e-mailu a hesla v Clerk Dashboarde.')
   }
  }catch(error){message.textContent=authError(error);submit.disabled=false}
 }
 document.querySelector('[data-reset-password]')?.addEventListener('click',()=>forgotPasswordForm(form.elements.email.value.trim()))
}
function verificationForm(title,email,onVerify){
 authWindow('NITRA SPACE / OVERENIE',`<div class="auth-heading"><span class="auth-kicker">KROK 02 · OVERENIE</span><h2>${html(title)}</h2><p>Šesťmiestny kód sme poslali ${email?`na <strong>${html(email)}</strong>`:'na e-mail priradený k účtu'}. Skontroluj aj priečinok so spamom.</p></div><form class="auth-fields" data-code-form><label>Overovací kód<input name="code" inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9]{6}" maxlength="6" placeholder="000000" autofocus></label><p class="auth-message error" data-auth-message role="alert" aria-live="polite"></p><button class="auth-submit" type="submit">Potvrdiť kód <span aria-hidden="true">↗</span></button></form><div class="auth-inline-actions"><button class="auth-text-button" type="button" data-resend-code>Poslať nový kód</button><button class="auth-text-button" type="button" data-auth-back>Späť na prihlásenie</button></div>`)
 const form=document.querySelector('[data-code-form]'),message=form.querySelector('[data-auth-message]'),button=form.querySelector('[type=submit]')
 form.onsubmit=async event=>{event.preventDefault();if(button.disabled)return;button.disabled=true;message.textContent='';try{await onVerify(form.elements.code.value.trim())}catch(error){message.textContent=authError(error);button.disabled=false}}
 form.elements.code.addEventListener('input',()=>{if(/^[0-9]{6}$/.test(form.elements.code.value)&&!button.disabled)form.requestSubmit()})
 document.querySelector('[data-resend-code]').onclick=async event=>{const resend=event.currentTarget;resend.disabled=true;message.textContent='';try{const clerk=await getClerk();const flow=authFlowMode==='signup'?clerk.client.signUp.__internal_future:clerk.client.signIn.__internal_future;throwClerkError(authFlowMode==='signup'?await flow.verifications.sendEmailCode():await flow.mfa.sendEmailCode());message.className='auth-message success';message.textContent='Nový kód sme poslali na e-mail.'}catch(error){message.className='auth-message error';message.textContent=authError(error)}finally{resend.disabled=false}}
 document.querySelector('[data-auth-back]').onclick=event=>{event.preventDefault();navigate('/account')}
}
function clerkProfileForm(){
 const email=state.clerkUser?.primaryEmailAddress?.emailAddress||state.clerkUser?.emailAddresses?.find(item=>item.id===state.clerkUser?.primaryEmailAddressId)?.emailAddress||''
  authWindow('NITRA SPACE / DOKONČENIE PROFILU',`<div class="auth-heading"><span class="auth-kicker">POSLEDNÝ KROK</span><h2>Ešte pár údajov.</h2><p>Tvoje staré správy a dáta zostanú zachované.</p></div><form class="auth-fields" data-clerk-profile><label>Používateľské meno<input name="username" required minlength="4" maxlength="24" pattern="(?=.*[A-Za-z])[A-Za-z0-9_]{4,24}" autocomplete="username" autocapitalize="none" spellcheck="false" aria-describedby="username-hint"><span class="auth-hint" id="username-hint">4 až 24 znakov, aspoň jedno písmeno bez diakritiky. Povolené sú aj čísla a podčiarkovník.</span></label><label>Dátum narodenia <span class="auth-hint">Účet je dostupný od 16 rokov</span><input name="birth_date" type="date" required autocomplete="bday"></label><label>E-mail<input type="email" value="${html(email)}" disabled></label><p class="auth-message error" data-auth-message role="alert"></p><button class="auth-submit" type="submit">Pokračovať <span aria-hidden="true">↗</span></button></form>`)
 const form=document.querySelector('[data-clerk-profile]'),message=form.querySelector('[data-auth-message]'),button=form.querySelector('[type=submit]')
 form.onsubmit=async event=>{event.preventDefault();button.disabled=true;message.textContent='';try{await finishClerkLogin(profileValues(form))}catch(error){message.textContent=authError(error);button.disabled=false}}
}
function forgotPasswordForm(initialEmail=''){
 let flow=null,step='email',email=initialEmail
 const paint=()=>{
  const progress=['email','code','password'].indexOf(step)+1
  const fields=step==='email'?`<p class="auth-step-copy">Zadaj e-mail účtu. Pošleme ti bezpečný kód na obnovu.</p><label>E-mail<input name="email" type="email" required autocomplete="email" value="${html(email)}" placeholder="ty@email.sk" autofocus></label>`:step==='code'?`<p class="auth-step-copy">Kód sme poslali na <strong>${html(email)}</strong>. Ak ho nevidíš, skontroluj spam alebo si pošli nový.</p><label>Overovací kód<input name="code" inputmode="numeric" autocomplete="one-time-code" required minlength="4" maxlength="12" placeholder="000000" autofocus></label>`:`<p class="auth-step-copy">Vyber si nové heslo. Použi aspoň 8 znakov.</p><label>Nové heslo<span class="auth-password-wrap"><input name="password" type="password" minlength="8" autocomplete="new-password" required placeholder="Aspoň 8 znakov"><button type="button" data-password-toggle aria-label="Zobraziť heslo">${passwordToggleIcon(false)}</button></span></label><label>Zopakuj nové heslo<span class="auth-password-wrap"><input name="confirm" type="password" minlength="8" autocomplete="new-password" required placeholder="Zopakuj heslo"><button type="button" data-password-toggle aria-label="Zobraziť heslo">${passwordToggleIcon(false)}</button></span></label>`
  authWindow('NITRA SPACE / OBNOVA HESLA',`<div class="auth-heading"><span class="auth-kicker">OBNOVA ÚČTU · KROK ${String(progress).padStart(2,'0')} / 03</span><h2>${step==='email'?'Obnov si heslo.':step==='code'?'Skontroluj e-mail.':'Nastav nové heslo.'}</h2><p>Bezpečne obnov prístup k svojmu účtu Nitra Space.</p></div><div class="auth-progress" aria-label="Krok ${progress} z 3"><i class="${progress>=1?'active':''}"></i><i class="${progress>=2?'active':''}"></i><i class="${progress>=3?'active':''}"></i></div><form class="auth-fields" data-forgot-form>${fields}<p class="auth-message error" data-auth-message role="alert" aria-live="polite"></p><button class="auth-submit" type="submit">${step==='email'?'Poslať obnovovací kód':step==='code'?'Overiť kód':'Uložiť nové heslo'} <span aria-hidden="true">↗</span></button></form><div class="auth-inline-actions">${step==='code'?'<button class="auth-text-button" type="button" data-reset-resend>Poslať nový kód</button><button class="auth-text-button" type="button" data-reset-change-email>Zmeniť e-mail</button>':''}<button class="auth-text-button" type="button" data-auth-back>Späť na prihlásenie</button></div>`)
  const form=document.querySelector('[data-forgot-form]'),message=form.querySelector('[data-auth-message]'),button=form.querySelector('[type=submit]')
  wirePasswordToggles(form)
  form.onsubmit=async event=>{event.preventDefault();button.disabled=true;message.textContent='';try{
   if(step==='email'){email=form.elements.email.value.trim();const clerk=await getClerk();flow=clerk.client.signIn.__internal_future;throwClerkError(await flow.create({identifier:email}));throwClerkError(await flow.resetPasswordEmailCode.sendCode());step='code';paint();return}
   if(step==='code'){throwClerkError(await flow.resetPasswordEmailCode.verifyCode({code:form.elements.code.value.trim()}));step='password';paint();return}
   const password=form.elements.password.value;if(password!==form.elements.confirm.value)throw new Error('Heslá sa nezhodujú.')
   throwClerkError(await flow.resetPasswordEmailCode.submitPassword({password,signOutOfOtherSessions:true}));
   if(flow.status!=='complete')throw new Error('Clerk ešte nedokončil obnovu hesla. Skús to znova alebo si pošli nový kód.')
   throwClerkError(await flow.finalize())
   await finishClerkLogin()
  }catch(error){message.textContent=authError(error);button.disabled=false}}
  document.querySelector('[data-auth-back]').onclick=()=>authForm(false)
  document.querySelector('[data-reset-change-email]')?.addEventListener('click',()=>{flow=null;step='email';paint()})
  document.querySelector('[data-reset-resend]')?.addEventListener('click',async event=>{const resend=event.currentTarget;resend.disabled=true;message.className='auth-message';message.textContent='Posielam nový kód…';try{throwClerkError(await flow.resetPasswordEmailCode.sendCode());message.className='auth-message success';message.textContent='Nový kód sme poslali na e-mail.'}catch(error){message.className='auth-message error';message.textContent=authError(error)}finally{resend.disabled=false}})
 }
 paint()
}
async function inbox(){
  content('<section class="page-heading"><span>JEDEN ROZHOVOR MÔŽE NIEČO ZMENIŤ.</span><h1>Spoj sa.</h1></section><a class="random-link panel" href="/chat.html?return=%2Fmessages"><h2>Random anonymous chat ↗</h2><p>Bez profilu. Bez tlaku. Existujúci anonymný chat.</p></a><section id="inbox"></section>')
  if(!state.user){document.querySelector('#inbox').innerHTML='<section class="panel"><h2>Súkromné správy</h2><a href="/account" data-route>Prihlás sa pre žiadosti a konverzácie →</a></section>';return}
  const generation=state.generation
  const load=async()=>{
    const [requests,chats,notifications]=await Promise.all([db.rpc('request_inbox'),db.rpc('nitra_community_inbox'),db.from('notifications').select('id,type,read_at').is('read_at',null).limit(100)])
    if(requests.error||chats.error)throw requests.error||chats.error
    if(generation!==state.generation)return
    document.querySelector('#inbox').innerHTML=`<h2>Žiadosti</h2>${(requests.data?.connection_requests||[]).map(r=>`<article class="panel request-row"><strong>${html(r.display_name||r.username)}</strong><div class="actions"><button data-accept="${r.id}">Prijať</button><button data-ignore="${r.id}">Ignorovať</button><button data-block="${r.id}">Blokovať</button></div></article>`).join('')||'<p class="muted">Žiadne nové žiadosti.</p>'}<h2>Konverzácie <small>${notifications.data?.length||0} neprečítaných upozornení</small></h2>${chats.data.map(c=>`<a class="conversation-row panel" data-route href="/messages/${c.id}">${avatar(c)}<div><strong>${html(c.display_name||c.username)}</strong><p>${c.unread?`${c.unread} nových správ`:'Otvoriť rozhovor'}</p></div>${c.unread?'<i aria-label="Nová správa"></i>':''}</a>`).join('')||'<p class="muted">Konverzácie vzniknú po prijatí žiadosti.</p>'}`
    for(const action of ['accept','ignore'])document.querySelectorAll(`[data-${action}]`).forEach(b=>b.onclick=async()=>{b.disabled=true;const r=await db.rpc('nitra_community_respond',{p_requester:b.dataset[action],p_accept:action==='accept'});if(r.error){notice(r.error.message);b.disabled=false}else if(r.data)navigate('/messages/'+r.data);else load()})
    bindBlocks()
  }
  await load();const timer=setInterval(()=>{if(!document.hidden)load().catch(()=>{})},5000);onCleanup(()=>clearInterval(timer))
}
function bindBlocks(){document.querySelectorAll('[data-block]').forEach(b=>b.onclick=async()=>{if(!confirm('Zablokovať tento účet? Existujúci rozhovor sa odstráni.'))return;const {error}=await db.from('blocks').insert({blocker_id:state.user.id,blocked_id:b.dataset.block});if(error)notice(error.message);else navigate('/messages')})}
async function conversation(id){
  if(!await requireUser())return
  if(!/^[0-9a-f-]{36}$/i.test(id)){notice('Neplatná konverzácia.');return}
  const generation=state.generation
  const {data:inbox,error}=await db.rpc('nitra_community_inbox');if(error)throw error
  const chat=inbox.find(c=>c.id===id);if(!chat){content('<section class="empty">Konverzácia nie je dostupná.</section>');return}
  content(`<section class="dm-shell"><header><a href="/messages" data-route>←</a><strong>${html(chat.display_name||chat.username)}</strong><button data-block="${chat.other_id}">Blokovať</button><button data-report>Nahlásiť</button></header><button data-older>Staršie správy</button><div class="dm-messages" aria-live="polite"></div><small data-typing></small><form class="dm-composer"><label class="sr-only" for="dm-input">Správa</label><input id="dm-input" name="body" maxlength="2000" autocomplete="off" placeholder="Napíš správu…" required><button>Poslať</button></form></section>`)
  let rows=[],oldest=null,signature='',sending=false,lastTyping=0,typingTimer
  const list=document.querySelector('.dm-messages');const form=document.querySelector('.dm-composer');const input=form.elements.namedItem('body')
  const paint=()=>{const bottom=list.scrollHeight-list.scrollTop-list.clientHeight<90;list.innerHTML=rows.map(m=>`<div class="dm-bubble ${m.sender_id===state.user.id?'mine':''}"><p>${html(m.body)}</p><small>${new Date(m.created_at).toLocaleTimeString('sk-SK',{hour:'2-digit',minute:'2-digit'})}</small>${m.sender_id===state.user.id?`<button data-delete-message="${m.id}" aria-label="Vymazať správu">×</button>`:''}</div>`).join('');if(bottom||sending)list.scrollTop=list.scrollHeight;list.querySelectorAll('[data-delete-message]').forEach(b=>b.onclick=async()=>{if(!confirm('Vymazať správu pre oboch?'))return;const r=await db.from('direct_messages').delete().eq('id',b.dataset.deleteMessage).eq('sender_id',state.user.id);if(r.error)notice(r.error.message);else{rows=rows.filter(m=>m.id!==b.dataset.deleteMessage);paint()}})}
  const load=async(older=false)=>{let q=db.from('direct_messages').select('id,sender_id,body,created_at').eq('conversation_id',id).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(40);if(older&&oldest)q=q.lt('created_at',oldest);const {data,error}=await q;if(error)throw error;if(generation!==state.generation)return;if(older){rows=[...data.reverse(),...rows];oldest=rows[0]?.created_at;paint()}else{const next=data.reverse();const current=JSON.stringify(next);if(current!==signature){signature=current;rows=next;oldest=rows[0]?.created_at;paint()}}if(!document.hidden)await db.rpc('nitra_community_read',{p_conversation:id});document.querySelector('[data-older]').disabled=data.length<40}
  await load();list.scrollTop=list.scrollHeight
  const token=await db.auth.getSession();await db.realtime.setAuth(token.data.session?.access_token)
  const channel=db.channel(`dm:${id}`,{config:{private:true}}).on('broadcast',{event:'typing'},({payload})=>{if(payload?.sender!==chat.other_id)return;const el=document.querySelector('[data-typing]');if(!el)return;el.textContent=payload.active?'Píše…':'';clearTimeout(typingTimer);typingTimer=setTimeout(()=>{el.textContent=''},2500)}).subscribe()
  input.oninput=()=>{if(Date.now()-lastTyping<800)return;lastTyping=Date.now();channel.send({type:'broadcast',event:'typing',payload:{sender:state.user.id,active:!!input.value.trim()}})}
  const bottom=()=>{requestAnimationFrame(()=>{list.scrollTop=list.scrollHeight});setTimeout(()=>{list.scrollTop=list.scrollHeight},150)}
  input.onfocus=bottom
  form.onsubmit=async e=>{e.preventDefault();const body=input.value.trim();if(!body||sending)return;sending=true;form.querySelector('button').disabled=true;const {error}=await db.from('direct_messages').insert({conversation_id:id,sender_id:state.user.id,body});if(error)notice(error.message);else{input.value='';await channel.send({type:'broadcast',event:'typing',payload:{sender:state.user.id,active:false}});await load();bottom()}sending=false;form.querySelector('button').disabled=false;input.focus()}
  document.querySelector('[data-older]').onclick=()=>load(true).catch(()=>notice('Staršie správy sa nepodarilo načítať.'))
  document.querySelector('[data-report]').onclick=async()=>{const reason=prompt('Dôvod: spam, harassment, hate, sexual_content, impersonation, underage, other','spam');if(!reason)return;const r=await db.from('reports').insert({reporter_id:state.user.id,reported_user_id:chat.other_id,reason});notice(r.error?r.error.message:'Nahlásenie bolo odoslané.')}
  bindBlocks()
  document.body.classList.add('nitra-private-dm')
  const viewport=()=>{document.documentElement.style.setProperty('--dm-height',`${window.visualViewport?.height||innerHeight}px`);document.documentElement.style.setProperty('--dm-top',`${window.visualViewport?.offsetTop||0}px`);if(document.activeElement===input)bottom()}
  viewport();window.visualViewport?.addEventListener('resize',viewport);window.visualViewport?.addEventListener('scroll',viewport)
  const timer=setInterval(()=>{if(!document.hidden)load().catch(()=>notice('Spojenie sa obnovuje…'))},4000)
  onCleanup(()=>{document.body.classList.remove('nitra-private-dm');clearInterval(timer);clearTimeout(typingTimer);window.visualViewport?.removeEventListener('resize',viewport);window.visualViewport?.removeEventListener('scroll',viewport);db.removeChannel(channel)})
}
