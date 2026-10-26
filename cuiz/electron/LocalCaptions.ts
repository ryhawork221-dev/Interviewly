import { app, BrowserWindow } from "electron"
import { ChildProcessWithoutNullStreams, execFile, spawn } from "child_process"
import net from "net"

const PIPE_NAME = `free-cluely-speaker-${process.pid}`
const PIPE_PATH = `\\\\.\\pipe\\${PIPE_NAME}`

type CaptionSource = "mic" | "speaker"

let micChild: ChildProcessWithoutNullStreams | null = null
let speakerChild: ChildProcessWithoutNullStreams | null = null
let pipeServer: net.Server | null = null
let pipeSocket: net.Socket | null = null
let headerWritten = false
let announcedAudio = false
const pendingAudio: Buffer[] = []

const MIC_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "try {",
  "  Add-Type -AssemblyName System.Speech",
  "  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false",
  "  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine",
  "  $engine.SetInputToDefaultAudioDevice()",
  "  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))",
  "  $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(3)",
  "  $engine.BabbleTimeout = [TimeSpan]::FromSeconds(2)",
  "  $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(500)",
  "  [Console]::Out.WriteLine('R' + [char]9 + 'ready')",
  "  [Console]::Out.Flush()",
  "  while ($true) {",
  "    $result = $engine.Recognize()",
  "    if ($result -and -not [string]::IsNullOrWhiteSpace($result.Text)) {",
  "      [Console]::Out.WriteLine(('F' + [char]9 + $result.Text))",
  "      [Console]::Out.Flush()",
  "    }",
  "  }",
  "} catch {",
  "  [Console]::Error.WriteLine($_.Exception.Message)",
  "  exit 1",
  "}"
].join("\n")

const SPEAKER_SCRIPT = `
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Speech
  Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Threading;
public class LivePcmStream : Stream {
  readonly object gate = new object();
  MemoryStream buffer = new MemoryStream();
  long readPos;
  public override bool CanRead { get { return true; } }
  public override bool CanSeek { get { return true; } }
  public override bool CanWrite { get { return true; } }
  public override long Length { get { lock (gate) return buffer.Length; } }
  public override long Position {
    get { lock (gate) return readPos; }
    set { Seek(value, SeekOrigin.Begin); }
  }
  public override void Flush() {}
  public override long Seek(long offset, SeekOrigin origin) {
    lock (gate) {
      long next = readPos;
      if (origin == SeekOrigin.Begin) next = offset;
      else if (origin == SeekOrigin.Current) next = readPos + offset;
      else next = buffer.Length + offset;
      if (next < 0) next = 0;
      if (next > buffer.Length) next = buffer.Length;
      readPos = next;
      return readPos;
    }
  }
  public override void SetLength(long value) {}
  public override int Read(byte[] dst, int offset, int count) {
    var waited = 0;
    while (waited < 4000) {
      lock (gate) {
        var available = buffer.Length - readPos;
        if (available > 0) {
          var n = (int)Math.Min(count, available);
          buffer.Position = readPos;
          buffer.Read(dst, offset, n);
          readPos += n;
          return n;
        }
      }
      Thread.Sleep(20);
      waited += 20;
    }
    return 0;
  }
  public override void Write(byte[] src, int offset, int count) {
    lock (gate) {
      var end = buffer.Length;
      buffer.Position = end;
      buffer.Write(src, offset, count);
      if (readPos > 128000 && buffer.Length > 256000) {
        var keep = (int)(buffer.Length - (readPos - 32000));
        var rest = new byte[keep];
        buffer.Position = readPos - 32000;
        buffer.Read(rest, 0, keep);
        buffer = new MemoryStream();
        buffer.Write(rest, 0, keep);
        readPos = 32000;
      }
    }
  }
  public void Pump(Stream source) {
    var thread = new Thread(() => {
      var buf = new byte[8192];
      while (true) {
        int n;
        try { n = source.Read(buf, 0, buf.Length); }
        catch { break; }
        if (n > 0) Write(buf, 0, n);
        else Thread.Sleep(15);
      }
    });
    thread.IsBackground = true;
    thread.Start();
  }
}
'@
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
  $pipe = New-Object System.IO.Pipes.NamedPipeClientStream '.', 'PIPE_NAME', ([System.IO.Pipes.PipeDirection]::In)
  $pipe.Connect(8000)
  $live = New-Object LivePcmStream
  $live.Pump($pipe)
  $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo 16000, ([System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen), ([System.Speech.AudioFormat.AudioChannel]::Mono)
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  $engine.SetInputToAudioStream($live, $format)
  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(2)
  $engine.BabbleTimeout = [TimeSpan]::FromSeconds(2)
  $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(450)
  [Console]::Out.WriteLine('R' + [char]9 + 'ready')
  [Console]::Out.Flush()
  while ($true) {
    try {
      $result = $engine.Recognize()
      if ($result -and -not [string]::IsNullOrWhiteSpace($result.Text)) {
        [Console]::Out.WriteLine(('F' + [char]9 + $result.Text))
        [Console]::Out.Flush()
      }
    } catch {
      Start-Sleep -Milliseconds 200
    }
  }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
`

function killProcess(running: ChildProcessWithoutNullStreams | null) {
  if (!running || running.pid == null) return
  execFile("taskkill", ["/PID", String(running.pid), "/T", "/F"], () => {
    /* already exited */
  })
}

function readCaptions(
  running: ChildProcessWithoutNullStreams,
  window: BrowserWindow,
  source: CaptionSource
) {
  let buffer = ""
  running.stdout.setEncoding("utf8")
  running.stdout.on("data", (chunk: string) => {
    buffer += chunk
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ""
    if (window.isDestroyed()) return
    for (const line of lines) {
      const splitAt = line.indexOf("\t")
      if (splitAt < 1) continue
      const kind = line.slice(0, splitAt)
      if (kind === "R") {
        console.log(`Local captions (${source}) ready`)
        continue
      }
      if (kind !== "F") continue
      const text = line.slice(splitAt + 1).trim()
      if (!text || text === "ready") continue
      window.webContents.send("local-caption", { text, final: true, source })
    }
  })
  running.stderr.setEncoding("utf8")
  running.stderr.on("data", (chunk: string) => {
    const message = chunk.trim()
    if (message) console.error(`Local captions (${source}):`, message)
  })
}

function spawnRecognizer(script: string, window: BrowserWindow, source: CaptionSource) {
  const running = spawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-STA", "-Command", script],
    { windowsHide: true }
  )
  readCaptions(running, window, source)
  running.on("exit", (code) => {
    if (source === "speaker" || !code || window.isDestroyed()) return
    window.webContents.send("local-caption-error", "Live captions could not start.")
  })
  return running
}

function startSpeakerPipe() {
  headerWritten = false
  pendingAudio.length = 0
  pipeServer = net.createServer((socket) => {
    pipeSocket = socket
    headerWritten = true
    for (const chunk of pendingAudio) socket.write(chunk)
    pendingAudio.length = 0
  })
  pipeServer.on("error", (error) => console.error("Speaker audio pipe:", error.message))
  pipeServer.listen(PIPE_PATH)
}

export function pushSpeakerAudio(chunk: Buffer): void {
  if (!chunk.length) return
  if (!announcedAudio) {
    announcedAudio = true
    console.log(`Speaker audio flowing (${chunk.length} bytes)`)
  }
  if (pipeSocket && !pipeSocket.destroyed && headerWritten) {
    pipeSocket.write(chunk)
    return
  }
  pendingAudio.push(chunk)
  let bytes = pendingAudio.reduce((sum, part) => sum + part.length, 0)
  while (bytes > 256000 && pendingAudio.length > 1) {
    const removed = pendingAudio.shift()
    bytes -= removed?.length ?? 0
  }
}

export function stopLocalCaptions(): void {
  killProcess(micChild)
  killProcess(speakerChild)
  micChild = null
  speakerChild = null
  headerWritten = false
  announcedAudio = false
  pendingAudio.length = 0
  if (pipeSocket) {
    pipeSocket.destroy()
    pipeSocket = null
  }
  if (pipeServer) {
    pipeServer.close()
    pipeServer = null
  }
}

export function startLocalCaptions(window: BrowserWindow): void {
  stopLocalCaptions()
  if (process.platform !== "win32") {
    if (!window.isDestroyed()) {
      window.webContents.send("local-caption-error", "Live captions need Windows speech recognition on this computer.")
    }
    return
  }
  startSpeakerPipe()
  micChild = spawnRecognizer(MIC_SCRIPT, window, "mic")
  const speakerScript = SPEAKER_SCRIPT.replace("PIPE_NAME", PIPE_NAME)
  if (pipeServer?.listening) {
    speakerChild = spawnRecognizer(speakerScript, window, "speaker")
  } else {
    pipeServer?.once("listening", () => {
      speakerChild = spawnRecognizer(speakerScript, window, "speaker")
    })
  }
}

app.on("before-quit", () => stopLocalCaptions())
