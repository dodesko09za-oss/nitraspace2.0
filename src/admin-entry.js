import { schools, instagramInvite } from './school-invites.js'
import {setupNewsAdmin} from './instagram-news-admin.js'
import './admin-panel.css'
import {createClient} from '@supabase/supabase-js'
import {publishBatch,cropPhoto} from './features/tell-batch.js'
const root=document.querySelector('#socialApp')
const adminUrl='/admin'
async function session(body){
 const response=await fetch('/api/admin-session',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
 if(!response.ok)throw Error(response.status===401?'Nesprávne heslo.':'Overenie vstupu je nedostupné.')
 return response.json()
}
async function start(){
 if(!/^\/admin\/?$/.test(location.pathname)&&!new URLSearchParams(location.search).has('admin')){await import('./social.js');return}
 document.body.classList.add('admin-page')
 if(!(await session()).open){
 root.innerHTML='<form class="admin-card" id="unlock"><h1>Vstup do administrácie</h1><label>Heslo<input name="password" type="password" required autofocus></label><button>Odomknúť</button><p role="status"></p></form>'
 root.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;try{await session({password:f.password.value});location.reload()}catch(err){f.querySelector("p").textContent=err.message}}
 return
 }
 const db=createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY,{
   auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'nitra-admin-session'}
 })
 const tokens=await session({exchange:true})
 const login=await db.auth.setSession(tokens)
 if(login.error)throw login.error
 const sections={news:'News',schools:'Školy',events:'Eventy',tells:'Unreleased Drops',users:'Používatelia',activity:'Aktivita účtov',stats:'Štatistiky'}
 const shell=document.createElement('main')
 shell.className='admin-workspace'
 shell.innerHTML=`
   <header class="admin-top">
     <div class="admin-brand"><img src="/nitra-space-logo-optimized.webp" alt=""><div><small>Nitra Space</small><strong>Administrácia</strong></div></div>
     <button id="lock" class="admin-lock-button">Zamknúť</button>
   </header>
   <nav class="admin-menu" aria-label="Sekcie administrácie">
     ${Object.entries(sections).map(([id,label])=>`<a href="#${id}">${label}</a>`).join('')}
   </nav>
   <div class="admin-main">
     <header class="admin-heading"><h1></h1></header>
     <div class="admin-content">
       <p id="admin-msg" role="status"></p>
       <section data-panel="news"><form><label>Odkaz na Instagram<input type="url" name="url" placeholder="https://www.instagram.com/p/…" required></label><button class="admin-primary">Pridať príspevok</button></form><p role="status"></p><ul></ul></section>
       <section data-panel="schools">
         <form id="school-invites">
           <label>Škola <select name="school_id">${schools.map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
           <label>Pozvánka do skupiny <input name="invite_url" type="url" placeholder="https://ig.me/j/…" maxlength="500" required></label>
           <button class="admin-primary" type="submit">Uložiť pozvánku</button>
           <button type="button" data-remove-school-invite>Odstrániť odkaz</button>
           <p role="status"></p>
         </form>
       </section>
       <section data-panel="tells">
         <form id="batch"><h2>Pridať drop</h2><label>Názov <input name="title" maxlength="80"></label><label>Popis <textarea name="description" maxlength="1200"></textarea></label>
           <label class="admin-upload">Vybrať fotky<input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp" required></label>
           <ol></ol><button class="admin-primary">Zverejniť drop</button>
         </form>
         <details class="admin-moderation">
           <summary>Moderovať komentáre a lajky</summary>
           <button type="button" class="admin-danger" data-delete-all-tells disabled>Vymazať všetky príspevky</button>
           <dialog class="admin-delete-dialog" aria-labelledby="tell-delete-title">
             <form>
               <h2 id="tell-delete-title"></h2>
               <p>Spolu s príspevkami sa odstránia aj ich komentáre a lajky.</p>
               <label>Na potvrdenie napíš VYMAZAŤ<input name="confirmation" autocomplete="off"></label>
               <div><button type="button" data-cancel-delete>Zrušiť</button>
               <button type="submit" class="admin-danger">Potvrdiť vymazanie</button></div>
             </form>
           </dialog>
           <p role="status"></p><div data-moderation-posts></div>
           <button type="button" data-more-tells hidden>Staršie príspevky</button>
         </details>
       </section>
       <section data-panel="users"><form id="search"><input name="q" aria-label="Hľadať účet" placeholder="Meno alebo e-mail"><button class="admin-primary">Hľadať</button></form><ul></ul></section>
       <section data-panel="activity"><ul></ul></section>
     </div>
   </div>`
 root.before(shell)
 shell.querySelector('.admin-content').append(root)
 const msg=shell.querySelector('#admin-msg'),batch=shell.querySelector('#batch'),picker=batch.elements.photos
 shell.querySelector('#lock').onclick=async()=>{await session({lock:true});await db.auth.signOut({scope:'local'});location.replace(adminUrl)}
 let pending=[]
 let requestId
 const paths=new Map()
 const bucket=db.storage.from('unreleased-tells')
 const list=()=>batch.querySelector('ol').replaceChildren(...pending.map(file=>{
   const item=document.createElement('li')
   item.textContent=file.name
   return item
 }))
 picker.onchange=()=>{
   if(paths.size)void bucket.remove([...paths.values()])
   paths.clear()
   pending=Array.from(picker.files)
   requestId=crypto.randomUUID()
   list()
 }
 batch.onsubmit=async event=>{
   event.preventDefault()
   const button=batch.querySelector('button')
   if(button.disabled||!pending.length)return
   button.disabled=picker.disabled=true
   try {
     if(!(await session()).open)throw Error('Odomkni panel znova.')
     await publishBatch(pending,async file=>{
       const previous=paths.get(file)
       const path=previous||crypto.randomUUID()+'.jpg'
       const blob=await cropPhoto(file)
       paths.set(file,path)
       const {error}=await bucket.upload(path,blob,{contentType:'image/jpeg'})
       if(error&&!(previous&&String(error.statusCode)==='409'))throw error
     },(done,total)=>msg.textContent='Pripravené fotky: '+done+' / '+total)
     const {data,error}=await db.rpc('publish_tell_drop',{
       request_id:requestId,
       drop_title:batch.elements.title.value.trim(),
       drop_description:batch.elements.description.value.trim(),
       photos:pending.map(file=>paths.get(file))
     })
     if(error)throw error
     batch.reset()
     pending=[]
     paths.clear()
     list()
     postOffset=0
     postList.replaceChildren()
     if(moderation.open)await listModerationPosts()
     msg.textContent='DROP '+String(data).padStart(3,'0')+' je zverejnený.'
   }catch(error){msg.textContent='Drop sa nepodarilo zverejniť. '+error.message}
   finally{button.disabled=picker.disabled=false}
 }
 const moderation=shell.querySelector('.admin-moderation')
 const postList=moderation.querySelector('[data-moderation-posts]')
 const moreTells=moderation.querySelector('[data-more-tells]')
 const moderationStatus=moderation.querySelector('[role=status]')
 const deleteAll=moderation.querySelector('[data-delete-all-tells]')
 const moderationPage=20
 let deleting=false
 async function deletePosts(post){
   if(deleting)return
   deleting=true
   deleteAll.disabled=true
   moderation.setAttribute('aria-busy','true')
   try{
     moderationStatus.textContent=post?'Mažem príspevok…':'Mažem všetky príspevky…'
     const paths=post
       ? [(await checked(db.from('unreleased_tells').delete().eq('id',post.id).select('photo_path').single())).photo_path]
       : await checked(db.rpc('delete_all_tells'))
     postOffset=0
     postList.replaceChildren()
     await listModerationPosts()
     moderationStatus.textContent='Počet vymazaných príspevkov: '+paths.length
     let photoErrors=0
     for(let offset=0;offset<paths.length;offset+=100){
       try{await checked(db.storage.from('unreleased-tells').remove(paths.slice(offset,offset+100)))}
       catch{photoErrors++}
     }
     moderationStatus.textContent=photoErrors
       ? 'Príspevky sú vymazané. Niektoré fotky sa nepodarilo odstrániť z úložiska.'
       : 'Počet vymazaných príspevkov: '+paths.length
   }catch(error){moderationStatus.textContent=error.message}
   finally{
     deleting=false
     deleteAll.disabled=!postOffset
     moderation.removeAttribute('aria-busy')
   }
 }
 const deleteDialog=moderation.querySelector('.admin-delete-dialog')
 const deleteForm=deleteDialog.querySelector('form')
 const confirmation=deleteForm.elements.confirmation
 const confirmDelete=deleteForm.querySelector('[type=submit]')
 let selectedPost
 function askToDelete(post){
   if(deleting||deleteDialog.open)return
   selectedPost=post
   deleteForm.reset()
   deleteDialog.querySelector('h2').textContent=post?'Vymazať príspevok?':'Vymazať všetky Tells?'
   confirmation.closest('label').hidden=Boolean(post)
   confirmDelete.disabled=!post
   deleteDialog.showModal()
 }
 confirmation.oninput=()=>{confirmDelete.disabled=!/^vymaza[tť]$/iu.test(confirmation.value.trim())}
 deleteForm.querySelector('[data-cancel-delete]').onclick=()=>deleteDialog.close()
 deleteForm.onsubmit=event=>{
   event.preventDefault()
   if(!selectedPost&&!/^vymaza[tť]$/iu.test(confirmation.value.trim()))return
   deleteDialog.close()
   void deletePosts(selectedPost)
 }
 deleteAll.onclick=()=>askToDelete()
 const checked=async query=>{const result=await query;if(result.error)throw result.error;return result.data}
 let postOffset=0
 function node(tag,text){const element=document.createElement(tag);element.textContent=text;return element}
 async function moreComments(post,list,button) {
   button.disabled=true
   try {
     const offset=list.childElementCount
     const comments=await checked(db.from('tell_comments')
       .select('id,username,body,reply_to,tell_comment_likes(count)').eq('tell_id',post.id)
       .order('created_at',{ascending:false}).order('id').range(offset,offset+moderationPage))
     for(const comment of comments.slice(0,moderationPage)){
       const item=node('li','')
       const remove=node('button','Vymazať')
       item.append(node('strong',(comment.reply_to?'Odpoveď · ':'')+'@'+comment.username),node('p',comment.body),node('small','♥ '+comment.tell_comment_likes[0].count),remove)
       remove.onclick=async()=>{
         if(!confirm('Vymazať tento komentár?'))return
         remove.disabled=true
         try{
           await checked(db.from('tell_comments').delete().eq('id',comment.id).select('id').single())
           item.remove()
           if(!button.hidden)await moreComments(post,list,button)
         }catch(error){moderationStatus.textContent=error.message}
         finally{remove.disabled=false}
       }
       list.append(item)
     }
     button.hidden=comments.length<=moderationPage
   }catch(error){moderationStatus.textContent=error.message}
   finally{button.disabled=false}
 }
 async function listModerationPosts(){
   moreTells.disabled=true
   moderationStatus.textContent=''
   try{
     const posts=await checked(db.from('unreleased_tells').select('id,body,photo_path,created_at,release_number,tell_likes(count),tell_comments(count)')
       .order('created_at',{ascending:false}).order('id').range(postOffset,postOffset+moderationPage))
     for(const post of posts.slice(0,moderationPage)){
       const details=node('details','')
       const title='DROP '+String(post.release_number).padStart(3,'0')+' · '+(post.body||new Date(post.created_at).toLocaleString('sk-SK'))
       const summary=node('summary',title+' · ♥ '+post.tell_likes[0].count+' · Komentáre '+post.tell_comments[0].count)
       const list=node('ul','')
       const more=node('button','Načítať komentáre')
       more.type='button'
       const removePost=node('button','Vymazať príspevok')
       removePost.type='button'
       removePost.className='admin-danger'
       removePost.onclick=()=>askToDelete(post)
       details.append(summary,removePost,list,more)
       let loaded=false
       details.ontoggle=async()=>{
         if(!details.open||loaded)return
         loaded=true
         const photo=await db.storage.from('unreleased-tells').createSignedUrl(post.photo_path,3600)
         if(photo.data?.signedUrl){
           const image=node('img','');image.src=photo.data.signedUrl;image.alt=post.body||'Fotka z Tellu';details.insertBefore(image,list)
         }
         await moreComments(post,list,more)
       }
       more.onclick=()=>moreComments(post,list,more)
       postList.append(details)
     }
     postOffset+=Math.min(posts.length,moderationPage)
     moreTells.hidden=posts.length<=moderationPage
     deleteAll.disabled=deleting||!postOffset
     if(!postOffset)moderationStatus.textContent='Zatiaľ tu nie sú žiadne príspevky.'
   }catch(error){moderationStatus.textContent=error.message;moreTells.hidden=false}
   finally{moreTells.disabled=false}
 }
 moderation.ontoggle=()=>{if(moderation.open&&!postOffset&&!moreTells.disabled)void listModerationPosts()}
 moreTells.onclick=listModerationPosts
 const legacy=await import('./social.js')
 async function users(section,q=''){
 const {data,error}=await db.rpc('admin_list_users',{p_query:q,p_limit:200});if(error)throw error
 const ul=shell.querySelector('[data-panel="'+section+'"] ul');ul.replaceChildren()
 const rows=section==='activity'?data.filter(x=>x.last_sign_in_at).sort((a,b)=>b.last_sign_in_at.localeCompare(a.last_sign_in_at)):data
 for(const row of rows){const li=document.createElement('li');li.textContent=(row.username||row.display_name||row.email)+' '
 if(section==='activity')li.append(' · '+new Date(row.last_sign_in_at).toLocaleString('sk-SK'))
 else if(!row.is_admin){const btn=document.createElement('button');btn.textContent=row.is_banned?'Zrušiť ban':'Zabanovať';btn.onclick=async()=>{if(!confirm(btn.textContent+' tento účet?'))return;btn.disabled=true;try{const r=await db.functions.invoke('admin-users',{body:{user_id:row.id,action:row.is_banned?'unban':'ban'}});if(r.error)throw r.error;await users(section,q)}catch(err){msg.textContent=err.message}finally{btn.disabled=false}};li.append(btn)}ul.append(li)}
 }
 shell.querySelector('#search').onsubmit=e=>{e.preventDefault();users('users',e.currentTarget.q.value).catch(err=>msg.textContent=err.message)}
 const inviteForm=shell.querySelector('#school-invites')
 const school=inviteForm.elements.school_id
 const inviteInput=inviteForm.elements.invite_url
 const inviteStatus=inviteForm.querySelector('[role=status]')
 const schoolSave=inviteForm.querySelector('[type=submit]')
 const schoolRemove=inviteForm.querySelector('[data-remove-school-invite]')
 let savedInvites=new Map()
 let loadingInvites=false
 function showInvite(){
   inviteInput.value=savedInvites.get(Number(school.value))||''
   schoolRemove.disabled=!inviteInput.value
 }
 async function loadInvites(){
   if(loadingInvites)return
   loadingInvites=true
   school.disabled=inviteInput.disabled=schoolSave.disabled=schoolRemove.disabled=true
   try{
     const rows=await checked(db.from('school_instagram_invites').select('school_id,invite_url'))
     savedInvites=new Map(rows.map(row=>[row.school_id,row.invite_url]))
     showInvite()
     inviteStatus.textContent=''
     school.disabled=inviteInput.disabled=schoolSave.disabled=false
   }catch(error){inviteStatus.textContent='Pozvánky sa nepodarilo načítať. '+error.message}
   finally{loadingInvites=false}
 }
 school.onchange=()=>{showInvite();inviteStatus.textContent=''}
 async function saveInvite(remove=false){
   if(loadingInvites||schoolSave.disabled)return
   const id=Number(school.value)
   const invite=instagramInvite(inviteInput.value.trim())
   if(!remove&&!invite){inviteStatus.textContent='Vlož odkaz na Instagram skupinu, napríklad https://ig.me/j/…';return}
   if(remove&&!savedInvites.has(id))return
   school.disabled=inviteInput.disabled=schoolSave.disabled=schoolRemove.disabled=true
   try{
     const table=db.from('school_instagram_invites')
     if(remove){
       await checked(table.delete().eq('school_id',id).select('school_id').single())
       savedInvites.delete(id)
     }else{
       await checked(table.upsert({school_id:id,invite_url:invite}).select('school_id').single())
       savedInvites.set(id,invite)
     }
     showInvite()
     inviteStatus.textContent=remove?'Odkaz bol odstránený.':'Pozvánka je zverejnená.'
   }catch(error){inviteStatus.textContent=error.message}
   finally{
     school.disabled=inviteInput.disabled=schoolSave.disabled=false
     schoolRemove.disabled=!savedInvites.has(id)
   }
 }
 inviteForm.onsubmit=event=>{event.preventDefault();void saveInvite()}
 schoolRemove.onclick=()=>saveInvite(true)
 const loadInstagramNews=setupNewsAdmin(shell.querySelector('[data-panel=news]'),db)
 async function view(){
 const requested=location.hash.slice(1)
 const id=Object.hasOwn(sections,requested)?requested:'events'
 shell.querySelector('h1').textContent=sections[id]
 for(const link of shell.querySelectorAll('.admin-menu a')){
   if(link.hash==='#'+id)link.setAttribute('aria-current','page')
   else link.removeAttribute('aria-current')
 }
 for(const panel of shell.querySelectorAll('[data-panel]'))panel.hidden=panel.dataset.panel!==id
 root.hidden=!['events','stats'].includes(id)
 if(!root.hidden)await legacy.showAdminEvents(id==='stats',db)
 if(id==='news')await loadInstagramNews()
 if(id==='schools')await loadInvites()
 if(['users','activity'].includes(id))await users(id)}
 const refresh=()=>view().catch(err=>msg.textContent=err.message)
 window.addEventListener('hashchange',refresh);refresh()
}
start().catch(err=>{root.textContent=err.message})
