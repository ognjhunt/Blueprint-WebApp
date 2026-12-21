import { useEffect, useRef, useState } from "react";
import { REMOVE_VIDEO } from "@/lib/jobCheckVideo";
import { LineIcon } from "./BenchArt";

export function VideoAttachment({ file, noteId, onRemove }: { file: File; noteId: string; onRemove: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState("");
  const [duration, setDuration] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!URL.createObjectURL) return;
    const source = URL.createObjectURL(file);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [file]);

  function preview() {
    dialog.current?.showModal();
    void player.current?.play().catch(error => {
      // Closing while playback starts cancels play(). Native controls also allow a manual retry.
      if (error.name === "NotSupportedError") setFailed(true);
    });
  }

  return <>
    <div className="video-attachment">
      <button type="button" className="video-preview" aria-label={`Preview video: ${file.name}`} aria-haspopup="dialog"
        disabled={!url || failed} onClick={preview}>
        <span className="video-thumb">
          {url && !failed && <video src={url} muted playsInline preload="auto" aria-hidden="true"
            onLoadedMetadata={({ currentTarget: video }) => {
              if (!Number.isFinite(video.duration) || video.duration <= 0) return;
              const seconds = Math.round(video.duration);
              setDuration(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);
              video.currentTime = Math.min(2, video.duration / 2);
            }} onError={() => setFailed(true)} />}
          <LineIcon name={failed ? "clip" : "play"} />
        </span>
        <span className="video-details">
          <strong title={file.name}>{file.name}</strong>
          {failed || !url ? "Preview unavailable" : `${duration ? duration + " · " : ""}Preview video`}
        </span>
      </button>
      <button type="button" aria-label={REMOVE_VIDEO} aria-describedby={noteId} onClick={onRemove}><LineIcon name="close" /></button>
    </div>
    <dialog className="video-dialog" ref={dialog} aria-label="Video preview" onClose={() => player.current?.pause()}>
      <button type="button" aria-label="Close preview" onClick={() => dialog.current?.close()}><LineIcon name="close" /></button>
      {failed ? <p>Preview unavailable in this browser.</p> :
        <video ref={player} src={url || undefined} controls playsInline preload="none" onError={() => setFailed(true)} />}
    </dialog>
  </>;
}
