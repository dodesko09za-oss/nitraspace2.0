import './launcher-wall.css'

const video=document.querySelector('.moving-wall')
const indicators=document.querySelector('.status .indicators')
const toggle=document.createElement('button')
toggle.type='button'
toggle.id='wall-toggle'
indicators.before(toggle)
const motion=matchMedia('(prefers-reduced-motion: reduce)')
let playingWanted=!motion.matches
function label(){
 const name=video.paused?'Pustiť pozadie':'Pozastaviť pozadie'
 toggle.setAttribute('aria-label',name)
 toggle.title=name
 toggle.textContent=video.paused?'▶':'Ⅱ'
}
function sync(){
 if(!playingWanted||document.hidden){video.pause();return}
 if(!video.hasAttribute('src'))video.src=video.dataset.src
 video.play().catch(label)
}
toggle.onclick=()=>{playingWanted=video.paused;sync()}
video.addEventListener('play',label)
video.addEventListener('pause',label)
document.addEventListener('visibilitychange',sync)
motion.addEventListener('change',()=>{playingWanted=!motion.matches;sync()})
label()
sync()
