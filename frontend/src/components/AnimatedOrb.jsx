import React from "react";
import { Mic, MicOff } from "lucide-react";

export default function AnimatedOrb({ state, onClick, disabled, ariaLabel }) {
    // state: "idle" | "listening" | "processing" | "speaking" | "error"
    const isListening = state === "listening";

    return (
        <div className={`orb-stage orb-stage-${state}`}>
            <span className="orb-ring orb-ring-3" aria-hidden="true" />
            <span className="orb-ring orb-ring-2" aria-hidden="true" />
            <span className="orb-ring orb-ring-1" aria-hidden="true" />

            <button
                type="button"
                id="mic-button"
                className={`orb-circle orb-circle-${state}`}
                onClick={onClick}
                disabled={disabled}
                aria-label={ariaLabel}
                title={ariaLabel}
            >
                <span className="orb-sheen" aria-hidden="true" />
                <span className="orb-mic-wrap" aria-hidden="true">
                    {isListening ? (
                        <MicOff size={34} strokeWidth={2.2} />
                    ) : (
                        <Mic size={34} strokeWidth={2.2} />
                    )}
                </span>
            </button>
        </div>
    );
}
