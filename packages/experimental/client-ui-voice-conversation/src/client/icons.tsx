/** Inline icons shared by the call sheet and the composer call bar. */

/** Phone handset for starting and ending a voice call. */
export function PhoneIcon({ hangup = false, size = 18 }: { hangup?: boolean; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"
    style={hangup ? { transform: 'rotate(135deg)' } : undefined}>
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2.1Z" />
  </svg>
}

/** Camera outline used to toggle the video stream without ending the call. */
export function CameraIcon({ off = false, size = 18 }: { off?: boolean; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M15 8.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-1.5" />
    <path d="m15 8.5 5-2.5v12l-5-2.5" />
    {off && <path d="m3 3 18 18" />}
  </svg>
}

/** Microphone outline with a slash while muted. */
export function MicIcon({ off = false, size = 18 }: { off?: boolean; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <rect x="9" y="2.5" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    {off && <path d="m4 4 16 16" />}
  </svg>
}

/** Speaker outline with a slash while call audio is muted. */
export function SpeakerIcon({ off = false, size = 18 }: { off?: boolean; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" />
    {off ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M16 8.5a5 5 0 0 1 0 7" />}
  </svg>
}

/** Chevron for opening the full call sheet. */
export function ChevronIcon({ up = false, size = 16 }: { up?: boolean; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={up ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
  </svg>
}

/** Gear for toggling the call sheet's voice options. */
export function GearIcon({ size = 20 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <circle cx="12" cy="12" r="3.2" />
    <path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l1.7-1.2-1.9-3.3-2 .8a7.7 7.7 0 0 0-2.6-1.5L14.1 3h-4.2l-.5 2.3a7.7 7.7 0 0 0-2.6 1.5l-2-.8L2.9 9.3l1.7 1.2a7.7 7.7 0 0 0 0 3l-1.7 1.2 1.9 3.3 2-.8a7.7 7.7 0 0 0 2.6 1.5l.5 2.3h4.2l.5-2.3a7.7 7.7 0 0 0 2.6-1.5l2 .8 1.9-3.3z" />
  </svg>
}

/** Chat bubble used to collapse the sheet and return to the conversation. */
export function ChatIcon({ size = 20 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M20.5 11.5a7.5 7.5 0 0 1-7.5 7.5H8l-4.5 2v-3.4A7.4 7.4 0 0 1 3.5 11.5a7.5 7.5 0 0 1 7.5-7.5h2a7.5 7.5 0 0 1 7.5 7.5Z" />
  </svg>
}

/** Play triangle for a voice preview. */
export function PlayIcon({ size = 14 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M8 5.2v13.6a.6.6 0 0 0 .9.5l10.6-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5Z" />
  </svg>
}

/** Stop square shown while a voice preview is playing. */
export function StopIcon({ size = 14 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    <rect x="6" y="6" width="12" height="12" rx="2.4" />
  </svg>
}

/** Rounded sound-blob avatar used at the top of the call sheet. */
export function CallAvatar({ size = 56 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="dsh-voice-avatar" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#f6b45c" />
        <stop offset="0.55" stopColor="#dd9034" />
        <stop offset="1" stopColor="#b86a1d" />
      </linearGradient>
    </defs>
    <rect width="48" height="48" rx="16" fill="url(#dsh-voice-avatar)" />
    <rect x="14" y="17" width="5.5" height="14" rx="2.7" fill="#3a2410" transform="rotate(-14 17 24)" />
    <rect x="28.5" y="17" width="5.5" height="14" rx="2.7" fill="#3a2410" transform="rotate(14 31 24)" />
  </svg>
}
