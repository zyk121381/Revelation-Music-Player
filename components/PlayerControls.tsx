import React from 'react';
import { Play, Pause, SkipBack, SkipForward, Shuffle, Repeat1, Loader2 } from 'lucide-react';
import { PlayMode } from '../types';

interface PlayerControlsProps {
  isPlaying: boolean;
  isBuffering?: boolean;
  onPlayPause: () => void;
  onNext: () => void;
  onPrev: () => void;
  playMode: PlayMode;
  themeColor?: string;
}

export const PlayerControls: React.FC<PlayerControlsProps> = ({
  isPlaying,
  isBuffering = false,
  onPlayPause,
  onNext,
  onPrev,
  playMode,
  themeColor = '#4ade80'
}) => {
  return (
    <div className="flex items-center justify-center gap-6 sm:gap-8 relative">
      <button onClick={onPrev} className="text-gray-300 hover:text-white transition-transform active:scale-95 p-2 hover:bg-white/10 rounded-full">
        <SkipBack size={24} fill="currentColor" />
      </button>

      <div className="relative flex items-center justify-center">
        {isBuffering && (
          <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/75 border border-white/15 text-[11px] text-white/90 whitespace-nowrap pointer-events-none shadow-lg">
            <Loader2 size={12} className="animate-spin" style={{ color: themeColor }} />
            <span>缓冲中…</span>
          </div>
        )}
        <button
          onClick={onPlayPause}
          className="bg-white text-black rounded-full p-3 hover:scale-105 transition-transform active:scale-95 shadow-lg shadow-white/10"
        >
          {isPlaying ? (
            <Pause size={28} fill="currentColor" />
          ) : (
            <Play size={28} fill="currentColor" className="ml-1" />
          )}
        </button>
      </div>

      <button onClick={onNext} className="text-gray-300 hover:text-white transition-transform active:scale-95 p-2 hover:bg-white/10 rounded-full">
        <SkipForward size={24} fill="currentColor" />
      </button>

      {/* 仅在激活时显示的移动端随机播放指示器 */}
      {playMode !== PlayMode.SEQUENCE && (
        <div className="sm:hidden absolute -right-2 -top-2" style={{ color: themeColor }}>
           {playMode === PlayMode.SHUFFLE ? <Shuffle size={14}/> : <Repeat1 size={14}/>}
        </div>
      )}
    </div>
  );
};
