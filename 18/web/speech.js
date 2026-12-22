const browserRecognition = window.SpeechRecognition || window.webkitSpeechRecognition

export function canBrowserRecognize() {
  return Boolean(browserRecognition)
}

export function recognizeBrowser(onText, onStatus) {
  if (!browserRecognition) throw new Error('当前浏览器没有可用的端侧识别。')
  const recog = new browserRecognition()
  recog.lang = 'zh-CN'
  recog.continuous = false
  recog.interimResults = false
  recog.maxAlternatives = 1
  recog.processLocally = true
  recog.onstart = () => onStatus('正在本机识别，请说一笔完整流水。')
  recog.onerror = event => onStatus('浏览器端侧识别失败（' + event.error + '），可改用 Windows 离线识别或打字。')
  recog.onresult = event => onText(event.results[0][0].transcript)
  recog.onend = () => onStatus('')
  recog.start()
  return recog
}
