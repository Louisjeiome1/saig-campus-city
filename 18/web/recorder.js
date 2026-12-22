export async function recordOnce(onStatus) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前浏览器不能调用麦克风。')
  const stream = await navigator.mediaDevices.getUserMedia({audio: {
    echoCancellation: true, noiseSuppression: true, channelCount: 1,
  }})
  const context = new AudioContext()
  const source = context.createMediaStreamSource(stream)
  const processor = context.createScriptProcessor(4096, 1, 1)
  const chunks = []
  processor.onaudioprocess = event => {
    const data = event.inputBuffer.getChannelData(0)
    const pcm = new Int16Array(data.length)
    for (let i = 0; i < data.length; i++) pcm[i] = Math.max(-1, Math.min(1, data[i])) * 32767
    chunks.push(pcm)
  }
  source.connect(processor)
  processor.connect(context.destination)
  onStatus('正在录音，最多 15 秒。说完请停顿。')
  await new Promise(resolve => setTimeout(resolve, 15000))
  processor.disconnect()
  source.disconnect()
  stream.getTracks().forEach(track => track.stop())
  await context.close()
  const sourceRate = context.sampleRate
  const sourceSamples = new Float32Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
  let sourceOffset = 0
  for (const chunk of chunks) {
    sourceSamples.set(chunk, sourceOffset)
    sourceOffset += chunk.length
  }
  const targetLength = Math.floor(sourceSamples.length * 16000 / sourceRate)
  const pcm = new Int16Array(targetLength)
  for (let i = 0; i < targetLength; i++) {
    const position = i * sourceRate / 16000
    const left = Math.floor(position)
    const right = Math.min(left + 1, sourceSamples.length - 1)
    const ratio = position - left
    const sample = sourceSamples[left] * (1 - ratio) + sourceSamples[right] * ratio
    pcm[i] = Math.max(-1, Math.min(1, sample)) * 32767
  }
  const bytes = new Uint8Array(pcm.buffer)
  onStatus('正在由 Windows 本机普通话引擎转写，音频不会上传。')
  return bytes
}

export function stopRecording() {}
