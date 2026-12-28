/** Camera ownership for one video call; frames leave as bounded JPEG data URLs. */

/** Localized camera failure identity; provider details never enter this browser error. */
export class VoiceCameraError extends Error {
  constructor(readonly kind: 'unavailable' | 'permission' | 'camera') { super(kind) }
}

/** Provider frame ceiling: two frames per second for every session. */
export const CAMERA_INTERVAL_MS = 500
/** Short-edge target recommended by the provider for realtime frames. */
export const CAMERA_SHORT_EDGE = 720
/** Maximum decoded JPEG bytes per frame; the provider drops oversized frames. */
export const CAMERA_FRAME_BYTES = 100 * 1024

/**
 * Fit a camera frame into the recommended short-edge size.
 * @param width - source width in pixels.
 * @param height - source height in pixels.
 * @returns even destination dimensions, or zeros for an unreadable source.
 */
export function frameSize(width: number, height: number): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) return { width: 0, height: 0 }
  const scale = Math.min(1, CAMERA_SHORT_EDGE / Math.min(width, height))
  const even = (value: number): number => Math.max(2, Math.round(value * scale / 2) * 2)
  return { width: even(width), height: even(height) }
}

async function encode(canvas: HTMLCanvasElement): Promise<Blob | undefined> {
  for (const quality of [0.75, 0.6, 0.5, 0.4]) {
    const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/jpeg', quality) })
    if (blob !== null && blob.size <= CAMERA_FRAME_BYTES) return blob
  }
  return undefined
}

async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

/** One camera stream sampled at the provider's two-frame-per-second ceiling. */
export class CameraCapture {
  private stream: MediaStream | undefined
  private video: HTMLVideoElement | undefined
  private canvas: HTMLCanvasElement | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private enabled = true
  private paused = false
  private busy = false
  private sequence = 0
  private disposed = false

  /**
   * @param onFrame - canonical base64 JPEG and its client sequence id.
   * @param onFailure - camera ended or frames could no longer be produced.
   * @param onStream - current preview stream, or undefined when the camera stops.
   */
  constructor(private readonly onFrame: (image: string, frameId: string) => void, private readonly onFailure: () => void,
    private readonly onStream: (stream: MediaStream | undefined) => void = () => {}) {}

  /**
   * Request the camera and begin sampling.
   * @returns the live preview stream.
   */
  async start(): Promise<MediaStream> {
    if (this.disposed) throw new VoiceCameraError('camera')
    if (typeof navigator === 'undefined' || navigator.mediaDevices?.getUserMedia === undefined) {
      throw new VoiceCameraError('unavailable')
    }
    this.stopStream()
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      })
    } catch (error) {
      console.error('[voice-call] camera getUserMedia failed', error)
      if (this.disposed) throw new VoiceCameraError('camera')
      throw new VoiceCameraError(error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError') ? 'permission' : 'camera')
    }
    if (this.disposed || !this.enabled) {
      stream.getTracks().forEach(track => { track.stop() })
      throw new VoiceCameraError('camera')
    }
    this.stream = stream
    for (const track of stream.getTracks()) track.addEventListener('ended', () => {
      if (this.stream === stream && !this.disposed) this.onFailure()
    }, { once: true })
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = stream
    this.video = video
    this.canvas = document.createElement('canvas')
    try { await video.play() } catch (_error) { /* muted autoplay may still advance frames */ }
    if (this.disposed) {
      this.stopStream()
      throw new VoiceCameraError('camera')
    }
    this.onStream(stream)
    this.schedule(0)
    return stream
  }

  /**
   * Turn the camera on or off; turning it off releases the device.
   * @param enabled - whether frames should be sent.
   */
  async setEnabled(enabled: boolean): Promise<void> {
    if (this.enabled === enabled && (enabled || this.stream === undefined)) return
    this.enabled = enabled
    if (enabled) {
      try { await this.start() } catch (error) { this.onFailure(); throw error }
    } else {
      this.stopStream()
    }
  }

  /** Skip frame sampling while the call is paused or previewing speech. */
  setPaused(paused: boolean): void { this.paused = paused }

  /** Release the camera and stop sampling. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.stopStream()
  }

  private stopStream(): void {
    if (this.timer !== undefined) { clearTimeout(this.timer); this.timer = undefined }
    this.stream?.getTracks().forEach(track => { track.stop() })
    this.stream = undefined
    this.video = undefined
    this.canvas = undefined
    this.onStream(undefined)
  }

  private schedule(delay = CAMERA_INTERVAL_MS): void {
    if (this.disposed) return
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      void this.emit().finally(() => { this.schedule() })
    }, delay)
  }

  private async emit(): Promise<void> {
    if (this.disposed || !this.enabled || this.paused || this.busy) return
    const video = this.video, canvas = this.canvas
    if (video === undefined || canvas === undefined || video.readyState < 2 || video.videoWidth < 1) return
    this.busy = true
    try {
      const size = frameSize(video.videoWidth, video.videoHeight)
      if (size.width === 0) return
      if (canvas.width !== size.width || canvas.height !== size.height) {
        canvas.width = size.width
        canvas.height = size.height
      }
      const context = canvas.getContext('2d')
      if (context === null) return
      context.drawImage(video, 0, 0, size.width, size.height)
      const blob = await encode(canvas)
      if (blob === undefined) return
      this.onFrame(await base64Of(blob), `frame_${++this.sequence}`)
    } catch (_error) {
      // A dropped frame is recoverable; the next tick tries again.
    } finally {
      this.busy = false
    }
  }
}