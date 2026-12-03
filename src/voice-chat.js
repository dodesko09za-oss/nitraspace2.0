import './voice-chat.css'
import { createVoicePlayer } from './voice-player.js'

const maxRecordingMs = 30_000
export const maxAudioBytes = 165 * 1024
const recordingTypes = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']

const microphone = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6"/></svg>'

export function voiceControls() {
  return `<button class="voice-mic" type="button" aria-label="Nahrať hlasovku" title="Nahrať hlasovku">${microphone}</button>`
}

export function createVoiceChat(sendAudio, onMessage) {
  const players = new Map()
  let mic, panel
  let capture, draft, draftUrl, draftPlayer, draftDuration, timer, clock
  let sendWhenStopped = false
  let mode = 'idle'
  let failure = ''
  let generation = 0
  let retryId

  function clearDraft() {
    if (draftUrl) URL.revokeObjectURL(draftUrl)
    draftPlayer?.querySelector("audio").pause()
    draft = draftUrl = draftPlayer = retryId = null
  }

  function stopTracks(stream) {
    for (const track of stream.getTracks()) track.stop()
  }

  function clearRecording() {
    clearInterval(clock)
    clearTimeout(timer)
    if (!capture) return
    const recorder = capture
    capture = null
    if (recorder.state !== 'inactive') recorder.stop()
    stopTracks(recorder.stream)
  }

  function reset() {
    generation++
    clearRecording()
    clearDraft()
    sendWhenStopped = false
    mode = 'idle'
    failure = ''
    paint()
  }

  function secondsLabel() {
    const seconds = Math.min(30, Math.floor((Date.now() - startedAt) / 1000))
    return '0:' + String(seconds).padStart(2, '0')
  }

  let startedAt = 0

  function paint() {
    if (!mic || !panel) return
    mic.classList.toggle('is-recording', mode === 'recording')
    mic.disabled = mode !== 'idle'
    panel.hidden = mode === 'idle' && !failure
    const cancel = '<button type="button" data-voice="cancel">Zahodiť</button>'
    if (mode === 'permission') {
      panel.innerHTML = `<span role="status">Povoľ prístup k mikrofónu.</span>${cancel}`
    } else if (mode === 'recording') {
      panel.innerHTML = `<span class="voice-status" aria-label="Nahráva sa"><i aria-hidden="true"></i><time>${secondsLabel()}</time></span>
        <div class="voice-actions">${cancel}<button class="voice-primary" type="button" data-voice="send">Odoslať</button></div>`
    } else if (mode === 'sending') {
      panel.innerHTML = '<span role="status">Odosiela sa…</span>'
    } else if (mode === 'ready') {
      panel.innerHTML = `
        <div class="voice-actions">${cancel}<button class="voice-primary" type="button" data-voice="send">Odoslať</button></div>`
      draftPlayer ??= createVoicePlayer(draftUrl, draftDuration, 'Náhľad hlasovej správy')
      panel.prepend(draftPlayer)
    } else {
      panel.textContent = failure
    }
  }

  function fail(message) {
    reset()
    failure = message
    paint()
    mic?.focus()
  }

  async function record() {
    if (mode !== 'idle') return
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder !== 'function') {
      fail('Tento prehliadač nevie nahrať hlasovku.')
      return
    }
    const attempt = ++generation
    mode = 'permission'
    paint()
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: true})
      if (attempt !== generation) {
        stopTracks(stream)
        return
      }
      const mimeType = recordingTypes.find(type => MediaRecorder.isTypeSupported(type))
      const recorder = new MediaRecorder(stream, {...(mimeType && {mimeType}), audioBitsPerSecond: 36_000})
      const parts = []
      recorder.ondataavailable = ({data}) => { if (data.size) parts.push(data) }
      recorder.onerror = () => {
        if (capture === recorder) fail('Nahrávanie zlyhalo. Skús to znova.')
      }
      recorder.onstop = () => {
        stopTracks(stream)
        if (capture !== recorder) return
        capture = null
        clearInterval(clock)
        clearTimeout(timer)
        draft = new Blob(parts, {type: recorder.mimeType || parts[0]?.type})
        if (!validAudio(draft)) {
          fail('Nahrávka je prázdna alebo príliš veľká. Skús to znova.')
          return
        }
        draftDuration = Math.min(maxRecordingMs, Date.now() - startedAt) / 1000
        if (sendWhenStopped) {
          void send()
          return
        }
        draftUrl = URL.createObjectURL(draft)
        mode = 'ready'
        paint()
        panel.querySelector('[data-voice="send"]').focus()
      }
      capture = recorder
      recorder.start()
      startedAt = Date.now()
      mode = 'recording'
      paint()
      panel.querySelector('[data-voice="send"]').focus()
      clock = setInterval(() => {
        const label = panel.querySelector('time')
        if (label) label.textContent = secondsLabel()
      }, 250)
      timer = setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop()
      }, maxRecordingMs)
    } catch (error) {
      if (stream) stopTracks(stream)
      if (attempt !== generation) return
      fail(error.name === 'NotAllowedError'
        ? 'Mikrofón je zablokovaný. Povoľ ho v prehliadači.'
        : 'Mikrofón sa nepodarilo spustiť.')
    }
  }

  function validAudio(audio) {
    return audio instanceof Blob && audio.size > 0 && audio.size <= maxAudioBytes
      && /^audio\/(?:mp4|webm|ogg)(?:;|$)/i.test(audio.type)
  }

  function deliver(id, audio, duration, mine) {
    const url = URL.createObjectURL(audio)
    players.set(url, createVoicePlayer(url, duration, 'Hlasová správa'))
    onMessage({id, text:'Hlasová správa', voiceUrl:url, mine})
  }

  function attachPlayers(root) {
    for (const slot of root.querySelectorAll('[data-voice-url]')) {
      const player = players.get(slot.dataset.voiceUrl)
      if (player) slot.append(player)
    }
  }

  function receive({id, audio, duration}) {
    if (typeof id !== "string" || !validAudio(audio)) return
    deliver(id, audio, Number.isFinite(duration) ? Math.min(30, Math.max(0, duration)) : 0, false)
  }

  async function send() {
    const id = retryId ??= crypto.randomUUID()
    const audio = draft
    const duration = draftDuration
    const attempt = generation
    mode = 'sending'
    paint()
    try {
      await sendAudio({id, audio, duration})
      if (attempt !== generation) return
      deliver(id, audio, duration, true)
      reset()
      mic.focus()
    } catch {
      if (attempt !== generation) return
      draftUrl ??= URL.createObjectURL(draft)
      mode = 'ready'
      paint()
      const warning = document.createElement('span')
      warning.setAttribute('role', 'status')
      warning.textContent = 'Hlasovka sa neodoslala. Skús znova.'
      panel.prepend(warning)
    }
  }

  function mount(microphoneButton, recordingPanel) {
    mic = microphoneButton
    panel = recordingPanel
    mic.onclick = record
    panel.onclick = ({target}) => {
      const action = target.closest('[data-voice]')?.dataset.voice
      if (action === 'cancel') {
        reset()
        mic.focus()
      } else if (action === 'send' && capture?.state === 'recording') {
        sendWhenStopped = true
        target.closest('[data-voice]').disabled = true
        capture.stop()
      } else if (action === 'send' && mode === 'ready') {
        void send()
      }
    }
    paint()
  }

  function clear() {
    reset()
    for (const [url, player] of players) {
      player.querySelector('audio').pause()
      URL.revokeObjectURL(url)
    }
    players.clear()
  }

  window.addEventListener('pagehide', clear)

  return {mount, attachPlayers, receive, clear}
}
