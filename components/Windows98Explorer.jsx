"use client";

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Windows98Window from './Windows98Window';
import { getWin98Icon, WIN98_ICONS } from '@/lib/win98-icons';
import { withBasePath } from '@/lib/asset-path';
import { play_sound } from '@/lib/win98-audio';

export const EXPLORER_HOME = '/';
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';
const LOCATION_POLL_MS = 400;

// "/Portfolium/projects/x/" -> "/projects/x/": the site path without the GitHub Pages base path
const strip_base_path = (pathname) => (
  BASE_PATH && pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length) || '/' : pathname
);

// what the address bar shows for a site path
const to_address = (path) => (typeof window === 'undefined' ? path : `${window.location.origin}${withBasePath(path)}`);

// address bar text -> site path, or null for another website (most of them refuse to be framed)
const to_site_path = (text) => {
  const value = text.trim();
  if(!value) return EXPLORER_HOME;

  const has_protocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  // "example.com" or "github.com/x": a website, not a page of this site
  if(!has_protocol && !value.startsWith('/') && /^[^\s/]+\.[a-z]{2,}(\/|$)/i.test(value)) return null;

  try
  {
    const url = new URL(has_protocol || value.startsWith('/') ? value : `/${value}`, window.location.origin);
    if(url.origin !== window.location.origin) return null;
    return strip_base_path(url.pathname) + url.search + url.hash;
  } catch
  {
    return null;
  }
};

const ToolbarButton = ({ label, glyph, onClick, disabled = false }) => (
  <button
    type = "button"
    onClick = {onClick}
    disabled = {disabled}
    title = {label}
    style = {{ minWidth: 0, padding: '2px 6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px', fontSize: '11px' }}
  >
    <span aria-hidden = "true" style = {{ fontSize: '14px', lineHeight: '14px' }}>{glyph}</span>
    <span>{label}</span>
  </button>
);

// Internet Explorer 4 style window that browses this portfolio's own pages in a frame
// request: { url, id }; a new id navigates the open window, even to the same url again
const Windows98Explorer = ({ request = null, onClose, onFocus, onMinimize, isMinimized, isActive, zIndex }) => {
  const frame_ref = useRef(null);
  const url = request?.url || EXPLORER_HOME;
  const [frame_src, set_frame_src] = useState(() => withBasePath(url));
  const [current_path, set_current_path] = useState(url);
  const [address, set_address] = useState(() => to_address(url));
  const [title, set_title] = useState('');
  const [is_loading, set_is_loading] = useState(true);
  const [status, set_status] = useState('Opening page...');

  // another "View Page" click while the window is open navigates it
  useEffect(() => {
    set_frame_src(withBasePath(url));
    set_current_path(url);
    set_address(to_address(url));
    set_is_loading(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.id]);

  // the framed pages navigate client-side (no load event), so follow their location
  useEffect(() => {
    const timer = setInterval(() => {
      try
      {
        const frame_window = frame_ref.current?.contentWindow;
        if(!frame_window) return;
        const path = strip_base_path(frame_window.location.pathname) + frame_window.location.search + frame_window.location.hash;
        set_current_path((prev) => {
          if(prev === path) return prev;
          set_address(to_address(path));
          return path;
        });
        set_title(frame_window.document.title || '');
      } catch
      {
        // a page from another site: its location can't be read
      }
    }, LOCATION_POLL_MS);

    return () => clearInterval(timer);
  }, []);

  const navigate = (path) => {
    play_sound('click');
    set_is_loading(true);
    set_status('Opening page...');
    set_current_path(path);
    set_address(to_address(path));
    // same src again: force a reload
    set_frame_src((prev) => (prev === withBasePath(path) ? `${withBasePath(path)}${path.includes('?') ? '&' : '?'}r=${Date.now()}` : withBasePath(path)));
  };

  const frame_history = (direction) => {
    play_sound('click');
    try
    {
      frame_ref.current?.contentWindow?.history.go(direction);
    } catch
    {
      // nothing to go back to
    }
  };

  const refresh = () => {
    play_sound('click');
    try
    {
      set_is_loading(true);
      frame_ref.current?.contentWindow?.location.reload();
    } catch
    {
      navigate(current_path);
    }
  };

  const submit_address = (e) => {
    e.preventDefault();
    const path = to_site_path(address);

    if(path === null)
    {
      // other websites block being shown in a frame; open them for real instead
      const href = /^https?:\/\//i.test(address.trim()) ? address.trim() : `https://${address.trim()}`;
      window.open(href, '_blank', 'noopener,noreferrer');
      set_status('Opened in a new browser tab.');
      return;
    }

    navigate(path);
  };

  const window_title = `${title || 'Portfolium'} - Microsoft Internet Explorer`;

  return (
    <Windows98Window
      title = {window_title}
      icon = {WIN98_ICONS.globe}
      onClose = {onClose}
      onFocus = {onFocus}
      onMinimize = {onMinimize}
      isMinimized = {isMinimized}
      isActive = {isActive}
      zIndex = {zIndex}
      width = {900}
      height = {640}
      resizable = {true}
      maximizable = {true}
      minimizable = {true}
    >
      <div style = {{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: 'MS Sans Serif, sans-serif', fontSize: '11px' }}>
        {/* toolbar */}
        <div style = {{ display: 'flex', gap: '2px', padding: '2px', borderBottom: '1px solid #808080', flexWrap: 'wrap', alignItems: 'center' }}>
          <ToolbarButton label = "Back" glyph = "◄" onClick = {() => frame_history(-1)} />
          <ToolbarButton label = "Forward" glyph = "►" onClick = {() => frame_history(1)} />
          <ToolbarButton label = "Stop" glyph = "✕" onClick = {() => { frame_ref.current?.contentWindow?.stop?.(); set_is_loading(false); set_status('Stopped.'); }} disabled = {!is_loading} />
          <ToolbarButton label = "Refresh" glyph = "↻" onClick = {refresh} />
          <ToolbarButton label = "Home" glyph = "⌂" onClick = {() => navigate(EXPLORER_HOME)} />
          <ToolbarButton label = "Projects" glyph = "▤" onClick = {() => navigate('/projects/')} />
          <div style = {{ marginLeft: 'auto', paddingRight: '4px' }}>
            <Image
              src = {getWin98Icon(WIN98_ICONS.windows)}
              alt = ""
              width = {24}
              height = {24}
              unoptimized
              style = {{ imageRendering: 'pixelated', opacity: is_loading ? 1 : 0.6 }}
            />
          </div>
        </div>

        {/* address bar */}
        <form onSubmit = {submit_address} style = {{ display: 'flex', alignItems: 'center', gap: '4px', padding: '3px 4px', borderBottom: '1px solid #808080' }}>
          <label htmlFor = "win98-ie-address">Address</label>
          <input
            id = "win98-ie-address"
            value = {address}
            onChange = {(e) => set_address(e.target.value)}
            onFocus = {(e) => e.target.select()}
            autoCapitalize = "off"
            autoCorrect = "off"
            spellCheck = {false}
            enterKeyHint = "go"
            style = {{ flex: 1, minWidth: 0 }}
          />
          <button type = "submit" style = {{ minWidth: 0, padding: '0 10px' }}>Go</button>
        </form>

        {/* page */}
        <div className = "sunken-panel" style = {{ flex: 1, minHeight: 0, background: 'white', position: 'relative' }}>
          <iframe
            ref = {frame_ref}
            src = {frame_src}
            title = "Internet Explorer page"
            onLoad = {() => { set_is_loading(false); set_status('Done'); }}
            style = {{ width: '100%', height: '100%', border: 0, display: 'block' }}
          />
        </div>

        {/* status bar */}
        <div className = "status-bar" style = {{ marginTop: '2px' }}>
          <p className = "status-bar-field" style = {{ flex: 1 }}>{is_loading ? 'Opening page...' : status}</p>
          <p className = "status-bar-field" style = {{ flex: '0 0 auto' }}>Internet zone</p>
        </div>
      </div>
    </Windows98Window>
  );
};

export default Windows98Explorer;
