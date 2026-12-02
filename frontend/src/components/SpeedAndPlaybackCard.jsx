import React from "react";
import { Pause, Play, Square, Volume2 } from "lucide-react";
import { SPEED_OPTIONS } from "../i18n";

export default function SpeedAndPlaybackCard({
    t,
    speed,
    onSpeedChange,
    playbackState,
    hasTextToSpeak,
    onTestAndSpeak,
    onPause,
    onResume,
    onStop,
}) {
    const isSpeaking = playbackState === "speaking";
    const isPaused = playbackState === "paused";

    return (
        <div className="speed-inner">
            <div className="panel-top-row">
                <h3 className="subsection-title">{t.voiceSpeedTitle}</h3>
                <span className="speed-value-badge">{speed.toFixed(2)}x</span>
            </div>

            <div className="speed-presets">
                {SPEED_OPTIONS.map((opt) => (
                    <button
                        key={opt.value}
                        type="button"
                        className={`speed-pill ${
                            Math.abs(speed - opt.value) < 0.01 ? "speed-pill-active" : ""
                        }`}
                        onClick={() => onSpeedChange(opt.value)}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>

            <div className="speed-slider-row">
                <span className="slider-bound">0.5x</span>
                <input
                    type="range"
                    id="voice-speed-slider"
                    className="speed-slider"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={speed}
                    onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
                    aria-label={t.voiceSpeedTitle}
                />
                <span className="slider-bound">2.0x</span>
            </div>

            <div className="playback-controls">
                <button
                    type="button"
                    id="test-and-speak-button"
                    className="btn btn-primary"
                    onClick={onTestAndSpeak}
                    disabled={!hasTextToSpeak}
                >
                    <Volume2 size={17} />
                    <span>{t.testAndSpeakBtn}</span>
                </button>

                <div className="playback-secondary">
                    {isSpeaking && (
                        <button type="button" className="btn btn-soft btn-sm" onClick={onPause}>
                            <Pause size={15} />
                            <span>{t.pauseBtn}</span>
                        </button>
                    )}

                    {isPaused && (
                        <button type="button" className="btn btn-soft btn-sm" onClick={onResume}>
                            <Play size={15} />
                            <span>{t.resumeBtn}</span>
                        </button>
                    )}

                    {(isSpeaking || isPaused) && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={onStop}>
                            <Square size={14} />
                            <span>{t.stopPlaybackBtn}</span>
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
