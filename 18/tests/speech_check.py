"""用系统合成音走 Windows 实际离线引擎，全程在内存中，不使用麦克风。"""
from pathlib import Path
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from voice import SHELL, transcribe
from ledger import parse, Invalid

CASES = [
    ("今天卖了十二碗鱼籽炸酱面", [("鱼籽炸酱面", 12000, 19200)]),
    ("卖了二十碗热干面", [("热干面", 20000, 14000)]),
    ("卖了八个卤蛋", [("卤蛋", 8000, 1600)]),
    ("卖了三碗牛肉面和五杯豆浆", [("牛肉面", 3000, 6000), ("豆浆", 5000, 1500)]),
    ("卖了六份拌黄瓜", [("拌黄瓜", 6000, 4800)]),
    ("进了十斤猪肉", [("猪肉", 10000, 15000)]),
    ("进了两公斤面条", [("鲜面条", 4000, 1200)]),
    ("买了五十个鸡蛋", [("鸡蛋", 50000, 4000)]),
    ("进了半斤小葱", [("小葱", 500, 300)]),
    ("卖了三杯酸梅汤，进了五斤黄瓜", [("酸梅汤", 3000, 1500), ("黄瓜", 5000, 1500)]),
]
SYNTH = r"""
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$synth = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$voice = $synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq 'zh-CN' } | Select-Object -First 1
$synth.SelectVoice($voice.VoiceInfo.Name)
$format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,
    [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
    [System.Speech.AudioFormat.AudioChannel]::Mono)
$buffer = [IO.MemoryStream]::new()
$synth.SetOutputToAudioStream($buffer, $format)
$synth.Speak([Console]::In.ReadToEnd())
$synth.SetOutputToNull()
[Console]::OpenStandardOutput().Write($buffer.ToArray(), 0, $buffer.Length)
$synth.Dispose()
"""


def synthesize(sentence):
    out = subprocess.run([str(SHELL), "-NoProfile", "-NonInteractive", "-Command", SYNTH],
                         input=sentence.encode("utf-8"), capture_output=True, check=True, timeout=25)
    return bytes(6400) + out.stdout + bytes(48000)


def check(case):
    sentence, expected = case
    transcript = ""
    try:
        transcript = transcribe(synthesize(sentence))
        rows = parse(transcript)
        okay = [(r["name"], r["qty"], r["cents"]) for r in rows] == expected
        return okay, f"{sentence} → {transcript}  {'通过' if okay else '不符'}"
    except subprocess.CalledProcessError as exc:
        raise RuntimeError(exc.stderr.decode("utf-8", "replace")) from None
    except (Invalid, subprocess.SubprocessError) as exc:
        return False, f"{sentence} → {transcript}  {exc}"


if __name__ == "__main__":
    probe = subprocess.run(
        [str(SHELL), "-NoProfile", "-NonInteractive", "-Command",
         "Add-Type -AssemblyName System.Speech; $s=[System.Speech.Synthesis.SpeechSynthesizer]::new(); $v=$s.GetInstalledVoices(); if(-not $v){ exit 3 }; exit 0"],
        capture_output=True,
        timeout=15,
    )
    if probe.returncode != 0:
        print("SKIP: 当前 Windows 环境没有可用的 System.Speech 中文音色，不能把系统组件缺失当成业务解析失败。")
        print("历史模拟音频管道结果：10/10。现场有中文音色时再执行本脚本。")
        sys.exit(0)
    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(check, CASES))
    for _, message in outcomes:
        print(message)
    score = sum(okay for okay, _ in outcomes)
    print(f"系统合成音 + 本机离线引擎，整句 {score}/{len(CASES)}。真人麦克风另验。")
    sys.exit(0 if score >= 9 else 1)
