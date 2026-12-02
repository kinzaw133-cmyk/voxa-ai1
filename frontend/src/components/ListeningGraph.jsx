import React from "react";

const DEFAULT_BARS = [0.22, 0.42, 0.68, 0.9, 0.55, 1.0, 0.62, 0.88, 0.48, 0.72, 0.3];

export default function ListeningGraph({ isListening, levels, hasSpeechActivity }) {
    if (!isListening) {
        return null;
    }

    const barValues =
        Array.isArray(levels) && levels.length > 0 ? levels : DEFAULT_BARS;

    return (
        <div
            className={`listening-graph ${
                hasSpeechActivity ? "listening-graph-active" : ""
            }`}
            aria-label="Live audio input waveform"
            role="status"
        >
            {barValues.map((val, idx) => {
                const clamped = Math.max(0.16, Math.min(1, val));
                const heightPx = Math.round(6 + clamped * 20);
                return (
                    <span
                        key={idx}
                        className="listening-bar"
                        style={{
                            height: `${heightPx}px`,
                            animationDelay: `${idx * 70}ms`,
                        }}
                    />
                );
            })}
        </div>
    );
}
