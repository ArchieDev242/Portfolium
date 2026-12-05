"use client";

import { useEffect, useRef, useState } from 'react';
import { FaPlay, FaExpand, FaCompress, FaExternalLinkAlt, FaStop } from 'react-icons/fa';
import { project_link_text } from '@/lib/project-kind';

const DEFAULT_RATIO = 16 / 9;

// a web build of the project, playable right on its page; nothing loads until the visitor clicks Play.
// size: the build's own canvas size ({ width, height }) for games that don't resize themselves:
// the frame is rendered at that size and scaled down to fit, so nothing gets cut off
// is_game: "Play" wording for games, "Open" wording for web apps and sites
const PlayableEmbed = ({ url, size, title, cover, is_game = true }) => {
  const link_text = project_link_text(is_game);
  const box_ref = useRef(null);
  const frame_ref = useRef(null);
  const [is_playing, set_is_playing] = useState(false);
  const [is_fullscreen, set_is_fullscreen] = useState(false);
  const [box_size, set_box_size] = useState({ width: 0, height: 0 });

  // track the box size (and fullscreen) to work out the scale
  useEffect(() => {
    const box = box_ref.current;
    if(!box) return;

    const measure = () => set_box_size({ width: box.clientWidth, height: box.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    measure();

    const on_fullscreen_change = () => set_is_fullscreen(document.fullscreenElement === box);
    document.addEventListener('fullscreenchange', on_fullscreen_change);

    return () => {
      observer.disconnect();
      document.removeEventListener('fullscreenchange', on_fullscreen_change);
    };
  }, []);

  const ratio = size ? size.width / size.height : DEFAULT_RATIO;
  const scale = size && box_size.width
    ? Math.min(box_size.width / size.width, is_fullscreen ? box_size.height / size.height : Infinity)
    : 1;

  const toggle_fullscreen = () => {
    if(document.fullscreenElement) document.exitFullscreen();
    else box_ref.current?.requestFullscreen?.();
  };

  const stop = () => {
    if(document.fullscreenElement) document.exitFullscreen();
    set_is_playing(false);
  };

  return (
    <div className = "space-y-3">
      <div
        ref = {box_ref}
        className = {`relative overflow-hidden rounded-xl bg-black ${is_fullscreen ? 'flex items-center justify-center' : ''}`}
        style = {is_fullscreen ? undefined : { aspectRatio: ratio }}
      >
        {is_playing ? (
          <iframe
            ref = {frame_ref}
            src = {url}
            title = {`${title} — ${is_game ? 'playable demo' : 'live demo'}`}
            allow = "fullscreen; autoplay; gamepad"
            onLoad = {() => frame_ref.current?.focus()}
            className = "border-0 block"
            style = {size ? {
              width: size.width,
              height: size.height,
              transform: `scale(${scale})`,
              transformOrigin: is_fullscreen ? 'center' : 'top left',
              position: is_fullscreen ? 'static' : 'absolute',
              flexShrink: 0
            } : { width: '100%', height: '100%', position: 'absolute', inset: 0 }}
          />
        ) : (
          <button
            type = "button"
            onClick = {() => set_is_playing(true)}
            className = "absolute inset-0 w-full h-full group"
            aria-label = {`${is_game ? 'Play' : 'Open'} ${title} in the browser`}
          >
            {cover && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src = {cover} alt = "" className = "absolute inset-0 w-full h-full object-cover opacity-40 blur-[2px] group-hover:opacity-60 transition-opacity" />
            )}
            <span className = "relative flex flex-col items-center gap-3">
              <span className = "w-20 h-20 rounded-full bg-accent-default text-black flex items-center justify-center text-3xl shadow-lg group-hover:scale-110 transition-transform">
                <FaPlay className = "ml-1" />
              </span>
              <span className = "text-white font-semibold text-lg drop-shadow">{link_text.cover}</span>
              <span className = "text-white/70 text-sm drop-shadow">{link_text.cover_hint}</span>
            </span>
          </button>
        )}
      </div>

      {is_playing && (
        <div className = "flex flex-wrap gap-2 text-sm">
          <button type = "button" onClick = {toggle_fullscreen} className = "inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#232329] hover:bg-[#2c2c33]">
            {is_fullscreen ? <FaCompress /> : <FaExpand />} Fullscreen
          </button>
          <a href = {url} target = "_blank" rel = "noopener noreferrer" className = "inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#232329] hover:bg-[#2c2c33]">
            <FaExternalLinkAlt /> Open in new tab
          </a>
          <button type = "button" onClick = {stop} className = "inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#232329] hover:bg-[#2c2c33]">
            <FaStop /> Stop
          </button>
          <span className = "self-center text-white/40">{is_game ? "Click the game first so it gets your keyboard." : "Click inside first so it gets your keyboard."}</span>
        </div>
      )}
    </div>
  );
};

export default PlayableEmbed;
