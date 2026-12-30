// Short how-to videos from RoboticGen/obo-educational-videos (built by tools/build_videos.py).
// One pops up next to Obo the first time a student uses a part it explains; the Learn menu
// replays any of them. Easy to mute or close, and never shown twice on its own.

import {useEffect, useRef, useState} from 'react';

import {useStore} from '../store';
import {Icon} from './icons';

import type {PartType} from '../circuit/parts';

export type Video = {id: string; topic: string; title: string; caption: string; duration: number};

let manifest: Promise<Video[]> | null = null;
export function loadVideos() {
  manifest ??= fetch('/videos/manifest.json')
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);
  return manifest;
}

export function useVideos() {
  const [list, setList] = useState<Video[]>([]);
  useEffect(() => {
    loadVideos().then(setList);
  }, []);
  return list;
}

/** first time a part with a video is placed, offer that video */
export async function offerVideoFor(type: PartType) {
  const v = (await loadVideos()).find((x) => x.topic === type);
  const s = useStore.getState();
  if (v && !s.seenVideos.includes(v.id) && !s.video) useStore.setState({video: v.id});
}

export function VideoCard() {
  const id = useStore((s) => s.video);
  const list = useVideos();
  const v = list.find((x) => x.id === id);
  const el = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);
  const close = () => {
    const s = useStore.getState();
    useStore.setState({video: null, seenVideos: id && !s.seenVideos.includes(id) ? [...s.seenVideos, id] : s.seenVideos});
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && id && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  useEffect(() => {
    // browsers may refuse sound without a click: fall back to muted
    el.current?.play().catch(() => {
      if (el.current) {
        el.current.muted = true;
        setMuted(true);
        el.current.play().catch(() => {});
      }
    });
  }, [v?.id]);
  if (!v) return null;
  return (
    <div className="video-card" role="dialog" aria-label={v.title} key={v.id}>
      <div className="video-head">
        <span className="video-kicker">Learn with Obo</span>
        <strong>{v.title}</strong>
        <button className="icon-btn" onClick={() => setMuted(!muted)} aria-label={muted ? 'Unmute' : 'Mute'}>
          {muted ? Icon.mute : Icon.sound}
        </button>
        <button className="icon-btn" onClick={close} aria-label="Close video">
          {Icon.close}
        </button>
      </div>
      <video ref={el} src={`/videos/${v.id}.mp4`} poster={`/videos/${v.id}.jpg`} muted={muted} playsInline controls onEnded={close} crossOrigin="anonymous">
        <track kind="captions" src={`/videos/${v.id}.vtt`} srcLang="en" label="English" default />
      </video>
      <p>{v.caption}</p>
    </div>
  );
}
