const barCount = 34
const rates = [1, 1.5, 2]
const speedLabel = rate => String(rate).replace('.', ',') + '×'
const formatTime = seconds => {
  const total = Math.max(0, Math.floor(seconds || 0))
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0')
}
const playIcon = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 5.7v12.6a.8.8 0 0 0 1.2.7l10-6.3a.8.8 0 0 0 0-1.4l-10-6.3a.8.8 0 0 0-1.2.7Z"/></svg>'
const pauseIcon = '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="7" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
let decodeContext
let playing

async function decodeWaveform(url) {
  const AudioContext = window.AudioContext || window.webkitAudioContext
  if (!AudioContext) return null
  decodeContext ??= new AudioContext()
  // Keep the shared decoder silent. The media element handles audio playback.
  const response = await fetch(url)
  const buffer = await decodeContext.decodeAudioData(await response.arrayBuffer())
  const samples = buffer.getChannelData(0)
  const step = Math.max(1, Math.floor(samples.length / barCount))
  const levels = Array.from({length:barCount}, (_, index) => {
    const start = index * step
    const end = Math.min(samples.length, start + step)
    let sum = 0
    for (let i = start; i < end; i++) sum += samples[i] ** 2
    return Math.sqrt(sum / Math.max(1, end - start))
  })
  const peak = Math.max(.001, ...levels)
  return {duration:buffer.duration, levels:levels.map(level => Math.sqrt(level / peak))}
}

export function createVoicePlayer(url, durationHint, label) {
  const player = document.createElement('div')
  player.className = 'voice-player'
  function sizeBubble(seconds) {
    player.style.setProperty('--clip-width', (152 + Math.min(30, Math.max(0, seconds || 0)) * 1.6) + 'px')
  }
  sizeBubble(durationHint)
  player.setAttribute('role', 'group')
  player.setAttribute('aria-label', label)
  player.innerHTML = `
    <audio preload="metadata" hidden></audio>
    <button class="voice-play" type="button" aria-label="Prehrať hlasovku">${playIcon}</button>
    <div class="voice-track">
      <div class="voice-waveform">
        <div class="voice-bars" aria-hidden="true">${'<i></i>'.repeat(barCount)}</div>
        <input type="range" min="0" max="1000" value="0" aria-label="Pozícia prehrávania" disabled>
      </div>
      <time class="voice-time"></time>
    </div>
    <button class="voice-speed" type="button" aria-label="Rýchlosť prehrávania 1×. Zmeniť rýchlosť."><span>1×</span></button>`

  const audio = player.querySelector('audio')
  const play = player.querySelector('.voice-play')
  const position = player.querySelector('input')
  const time = player.querySelector('time')
  const speed = player.querySelector('.voice-speed')
  const bars = [...player.querySelectorAll('.voice-bars i')]
  let rate = 0
  let duration = durationHint

  function sync() {
    const elapsed = Math.min(duration, audio.currentTime || 0)
    const progress = duration ? elapsed / duration : 0
    position.value = Math.round(progress * 1000)
    position.disabled = !duration
    position.setAttribute('aria-valuetext', formatTime(elapsed) + ' z ' + formatTime(duration))
    time.textContent = formatTime(elapsed || duration)
    bars.forEach((bar, index) => bar.classList.toggle('is-played', index / barCount < progress))
  }

  function syncPlay() {
    play.innerHTML = audio.paused ? playIcon : pauseIcon
    play.setAttribute('aria-label', audio.paused ? 'Prehrať hlasovku' : 'Pozastaviť hlasovku')
  }

  play.onclick = () => {
    if (!audio.paused) { audio.pause(); return }
    playing?.pause()
    audio.play().catch(() => { time.textContent = 'Nedá sa prehrať' })
  }
  audio.onplay = () => { playing = audio; syncPlay() }
  audio.onpause = () => { if (playing === audio) playing = null; syncPlay() }
  audio.onended = () => { syncPlay(); sync() }
  audio.ontimeupdate = sync
  audio.onloadedmetadata = () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) duration = audio.duration
    sync()
  }
  audio.onerror = () => {
    play.disabled = position.disabled = speed.disabled = true
    time.textContent = 'Nedá sa prehrať'
  }

  position.oninput = () => {
    if (!duration) return
    audio.currentTime = Number(position.value) * duration / 1000
    sync()
  }
  speed.onclick = () => {
    rate = (rate + 1) % rates.length
    audio.playbackRate = rates[rate]
    speed.firstElementChild.textContent = speedLabel(rates[rate])
    speed.classList.toggle('is-faster', rate !== 0)
    speed.setAttribute('aria-label', 'Rýchlosť prehrávania ' + speed.textContent + '. Zmeniť rýchlosť.')
  }

  audio.src = url
  sync()
  void decodeWaveform(url).then(shape => {
    if (!shape?.duration || play.disabled) return
    duration = shape.duration
    sizeBubble(duration)
    bars.forEach((bar, index) => bar.style.setProperty('--level', shape.levels[index]))
    sync()
  }).catch(() => {})
  return player
}
