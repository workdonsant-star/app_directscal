"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { audioLimit, recordedMeetingSchema, recordingType, transcriptionSchema, type RecordedMeeting } from "@/lib/contracts/organizational-memory";

function audioSize(bytes: number) {
  if (bytes < 1000) return bytes + (bytes === 1 ? " byte" : " bytes");
  const mb = bytes >= 1_000_000;
  return (bytes / (mb ? 1_000_000 : 1000)).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + (mb ? " MB" : " kB");
}

export function MeetingRecorder({ onComplete }: { onComplete: (meeting: RecordedMeeting, startedAt: string) => void }) {
  const [phase, setPhase] = useState<"idle" | "choose" | "starting" | "recording" | "ready" | "sending">("idle");
  const [captureAllowed, setCaptureAllowed] = useState(false);
  const [sendAllowed, setSendAllowed] = useState(false);
  const [online, setOnline] = useState(true);
  const [title, setTitle] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [audio, setAudio] = useState<Blob>();
  const [preview, setPreview] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const started = useRef(0);
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => {
    active.current?.abort();
    recorder.current?.stream.getTracks().forEach(track => track.stop());
  }, []);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function discard() {
    active.current?.abort();
    recorder.current?.stream.getTracks().forEach(track => track.stop());
    recorder.current = null;
    active.current = null;
    setCaptureAllowed(false);
    setSendAllowed(false);
    setAudio(undefined);
    setPreview("");
    setTitle("");
    setSeconds(0);
    setError("");
    setPhase("idle");
  }

  async function start(withCall: boolean) {
    if (!captureAllowed) return;
    setError("");
    setOnline(withCall);
    const type = typeof MediaRecorder !== "undefined" && recordingType.options.find(t => MediaRecorder.isTypeSupported(t));
    if (!type || !navigator.mediaDevices?.getUserMedia || (withCall && !navigator.mediaDevices.getDisplayMedia)) {
      setError("Captura indisponível. Abra o Symbach e a reunião no Chrome para computador.");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setPhase("starting");
    const tracks: MediaStreamTrack[] = [];
    let context: AudioContext | undefined;
    function release() {
      tracks.forEach(track => track.stop());
      if (context && context.state !== "closed") void context.close();
    }
    signal.addEventListener("abort", release, { once: true });
    function watchSource(source: MediaStream) {
      const inputs = source.getTracks();
      tracks.push(...inputs);
      if (signal.aborted) {
        release();
        return false;
      }
      function disconnected() {
        const media = recorder.current;
        if (!media) {
          discard();
          setError("A captura foi interrompida. Selecione novamente a fonte de áudio.");
        } else if (media.state === "recording") {
          setError("Uma fonte de áudio foi desconectada. A gravação parou. Confira a prévia.");
          media.stop();
        }
      }
      if (inputs.some(track => track.readyState === "ended")) {
        disconnected();
        return false;
      }
      for (const track of inputs) track.addEventListener("ended", disconnected, { signal });
      return true;
    }
    let failure = "Compartilhamento cancelado. Selecione a aba da reunião com o áudio ativado.";
    try {
      let call: MediaStream | undefined;
      if (withCall) {
        context = new AudioContext();
        const options = {
          video: { displaySurface: "browser" },
          audio: true,
          selfBrowserSurface: "exclude",
          surfaceSwitching: "exclude",
          systemAudio: "exclude",
        };
        call = await navigator.mediaDevices.getDisplayMedia(options);
        if (!watchSource(call)) return;
        const video = call.getVideoTracks()[0];
        failure = "Selecione a aba da reunião e ative “Compartilhar áudio da aba”.";
        if (video?.getSettings().displaySurface !== "browser" || !call.getAudioTracks().length) {
          throw new Error();
        }
        // O compartilhamento exige vídeo, mas só as faixas de áudio entram na gravação.
        video.enabled = false;
      }
      failure = "Sem acesso ao microfone. Permita o uso no navegador e recarregue a página.";
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
      if (!watchSource(mic)) return;
      let stream = mic;
      if (context && call) {
        failure = "Não foi possível combinar os áudios. Confira o compartilhamento e o microfone.";
        await context.resume();
        if (signal.aborted) return release();
        const mix = context.createMediaStreamDestination();
        for (const input of [mic, call]) {
          const source = context.createMediaStreamSource(input);
          const gain = context.createGain();
          gain.gain.value = 0.5;
          source.connect(gain).connect(mix);
        }
        stream = mix.stream;
        if (!watchSource(stream)) return;
      }
      const media = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 48000 });
      recorder.current = media;
      const chunks: Blob[] = [];
      let bytes = 0;
      media.ondataavailable = event => {
        if (controller.signal.aborted) return;
        chunks.push(event.data);
        bytes += event.data.size;
        setSeconds(Math.floor((Date.now() - started.current) / 1000));
        if (bytes >= audioLimit - 500_000 && media.state === "recording") media.stop();
      };
      media.onerror = () => {
        if (controller.signal.aborted) return;
        discard();
        setError("A gravação foi interrompida. Verifique o microfone.");
      };
      media.onstop = () => {
        release();
        if (controller.signal.aborted) return;
        if (!bytes || bytes > audioLimit) {
          discard();
          setError(bytes ? "Gravação acima de 24 MB. Grave em partes menores." : "Nenhum áudio captado.");
          return;
        }
        const clip = new Blob(chunks, { type });
        setAudio(clip);
        setPreview(URL.createObjectURL(clip));
        setPhase("ready");
      };
      started.current = Date.now();
      media.start(1000);
      setPhase("recording");
    } catch {
      if (signal.aborted) return;
      controller.abort();
      recorder.current = null;
      setPhase("choose");
      setError(failure);
    }
  }

  async function transcribe() {
    if (!audio || !sendAllowed || phase !== "ready") return;
    setSendAllowed(false);
    setPhase("sending");
    setError("");
    const date = new Date(started.current);
    const signal = active.current?.signal;
    try {
      const res = await fetch("/api/transcription", { method: "POST", body: audio, signal });
      const data = await res.json();
      if (signal?.aborted) return;
      if (!res.ok) {
        setError(data.error || "Não foi possível transcrever.");
        setPhase("ready");
        return;
      }
      const { text } = transcriptionSchema.parse(data);
      onComplete(recordedMeetingSchema.parse({
        id: crypto.randomUUID(),
        title: title.trim() || `Reunião das ${date.toLocaleTimeString("pt-BR")}`,
        date: new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
        minutes: Math.max(1, Math.ceil(seconds / 60)),
        participants: [], transcript: { excerpt: text },
      }), date.toISOString());
      discard();
    } catch {
      if (signal?.aborted) return;
      setError("Falha na transcrição. Confira a conexão e tente novamente.");
      setPhase("ready");
    }
  }

  return (
    <div className="flex flex-col items-end gap-2 text-sm">
      {phase === "choose" && (
        <div className="grid max-w-md gap-3">
          <p className="text-muted-foreground">
            O gravador usa o microfone e, em reuniões online, o áudio da aba escolhida.
            Você pode ouvir ou descartar a gravação antes de enviar à Groq. Limite de 24 MB.
          </p>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1 accent-primary" checked={captureAllowed}
              onChange={event => setCaptureAllowed(event.target.checked)} />
            Confirmo que os participantes autorizaram a gravação.
          </label>
        </div>
      )}
      {phase === "ready" && audio && (
        <div className="grid max-w-md gap-3">
          <p className="text-muted-foreground">
            {online ? "Aba e microfone" : "Microfone"} · {audioSize(audio.size)} de 24 MB.
            Ao concluir a transcrição ou escolher Descartar, o Symbach libera o áudio local. O texto fica apenas nesta página.
          </p>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1 accent-primary" checked={sendAllowed}
              onChange={event => setSendAllowed(event.target.checked)} />
            Autorizo o envio deste áudio à Groq para transcrição em português.
          </label>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {phase === "idle" ? <Button onClick={() => setPhase("choose")}><Mic aria-hidden />Gravar reunião</Button> : phase === "choose" ? <>
          <Button disabled={!captureAllowed} onClick={() => start(true)}>Online · aba e microfone</Button>
          <Button variant="outline" disabled={!captureAllowed} onClick={() => start(false)}>Presencial · microfone</Button>
          <Button variant="ghost" onClick={discard}>Cancelar</Button>
        </> : <>
          <Input aria-label="Título da reunião" placeholder="Título da reunião" className="w-56" maxLength={120} value={title} disabled={phase === "sending"} onChange={e => setTitle(e.target.value)} />
          {phase === "starting" && <span role="status">Aguardando permissões…</span>}
          {phase === "recording" && <Button className="tabular-nums" onClick={() => recorder.current?.stop()}><Square aria-hidden />Parar · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</Button>}
          {audio && <>
            <audio controls src={preview || undefined} className="h-8 w-60" aria-label="Ouvir gravação" />
            <Button disabled={phase === "sending" || !sendAllowed} onClick={transcribe}>{phase === "sending" ? "Transcrevendo…" : "Transcrever"}</Button>
          </>}
          {phase !== "sending" && <Button variant="ghost" onClick={discard}>Descartar</Button>}
        </>}
      </div>
      {phase === "choose" && <p className="max-w-md text-right text-muted-foreground">Para reuniões online, selecione a aba da chamada e ative “Compartilhar áudio da aba”.</p>}
      {phase === "recording" && online && <p role="status">Gravando aba e microfone. Silenciar na chamada não silencia este gravador.</p>}
      {(phase === "recording" || phase === "starting") && <p className="text-muted-foreground">Até 24 MB. Ao transcrever, o áudio será enviado à Groq. O texto fica apenas nesta página.</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}
