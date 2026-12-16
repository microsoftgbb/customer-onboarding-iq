import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { messageOf } from './ui.ts'

function subscribeToMotion(callback: () => void) {
  const query = matchMedia('(prefers-reduced-motion: reduce)')
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeToMotion, () => matchMedia('(prefers-reduced-motion: reduce)').matches, () => true)
}

export function useCompactGraph(): boolean {
  return useSyncExternalStore(
    useCallback((callback: () => void) => {
      const query = matchMedia('(max-width: 740px)')
      query.addEventListener('change', callback)
      return () => query.removeEventListener('change', callback)
    }, []),
    () => matchMedia('(max-width: 740px)').matches,
    () => true,
  )
}

export function useExperience() {
  const reduced = useReducedMotion()
  const [paused, setPaused] = useState(false)
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const [presenting, setPresenting] = useState(false)
  const [sound, setSound] = useState(false)
  const [warning, setWarning] = useState('')
  const audio = useRef<AudioContext | null>(null)
  const voices = useRef(new Set<OscillatorNode>())
  const stopped = paused || reduced

  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.add('theme-switching')
    root.dataset.theme = dark ? 'dark' : 'light'
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => root.classList.remove('theme-switching'))
    })
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
      root.classList.remove('theme-switching')
    }
  }, [dark])
  useEffect(() => {
    if (!warning) return
    const timer = setTimeout(() => setWarning(''), 7000)
    return () => clearTimeout(timer)
  }, [warning])
  useEffect(() => {
    const activeVoices = voices.current
    const visibility = () => {
      document.documentElement.classList.toggle('page-hidden', document.hidden)
      if (document.hidden) activeVoices.forEach(voice => voice.stop())
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      activeVoices.forEach(voice => voice.stop())
      const context = audio.current
      if (context && context.state !== 'closed') void context.close().catch(error => console.warn('Sound context could not close.', error))
      audio.current = null
    }
  }, [])

  const cue = useCallback((kind: 'chapter' | 'inspect' = 'chapter') => {
    const context = audio.current
    if (!sound || !context || context.state !== 'running' || document.hidden) return
    const notes = kind === 'inspect' ? [523.25] : [261.63, 392]
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const start = context.currentTime + index * .075
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(.022, start + .018)
      gain.gain.exponentialRampToValueAtTime(.0001, start + .26)
      oscillator.connect(gain).connect(context.destination)
      voices.current.add(oscillator)
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); voices.current.delete(oscillator) }
      oscillator.start(start)
      oscillator.stop(start + .28)
    })
  }, [sound])

  async function toggleSound() {
    if (sound) {
      voices.current.forEach(voice => voice.stop())
      setSound(false)
      return
    }
    try {
      if (!window.AudioContext) throw new Error('Optional sound is not supported by this browser.')
      if (!audio.current) audio.current = new AudioContext()
      await audio.current.resume()
      setSound(true)
    } catch (error) {
      console.warn('Optional sound could not start.', error)
      setWarning(messageOf(error, 'Sound could not start. The app remains available without sound.'))
    }
  }

  function toggleMotion() {
    if (reduced) setWarning('Motion follows your system’s reduced-motion setting.')
    else setPaused(value => !value)
  }

  return {
    paused: stopped, dark, presenting, sound, warning, cue, toggleMotion, toggleSound,
    toggleTheme: () => setDark(value => !value),
    togglePresentation: () => setPresenting(value => !value),
  }
}
