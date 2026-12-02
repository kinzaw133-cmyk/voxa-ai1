import React from "react";
import { Cpu, Languages, Mic, Sparkles, Volume2 } from "lucide-react";

const PIPELINE_STEPS = [
    { key: "voiceInput", label: "Voice Input", icon: Mic, number: 1 },
    { key: "preprocessing", label: "Text Prep", icon: Sparkles, number: 2 },
    { key: "vectorization", label: "Smart Match", icon: Cpu, number: 3 },
    { key: "aiModel", label: "Translate", icon: Languages, number: 4 },
    { key: "voiceOutput", label: "Voice Output", icon: Volume2, number: 5 },
];

const STATUS_LABELS = {
    idle: "Idle",
    ready: "Ready",
    listening: "Listening",
    processing: "Working",
    done: "Done",
    speaking: "Speaking",
    paused: "Paused",
    error: "Error",
};

export default function PipelineBar({ stageStates }) {
    return (
        <section className="glass-card pipeline-card" aria-label="Translation pipeline">
            <div className="pipeline-track">
                {PIPELINE_STEPS.map(({ key, label, icon: Icon, number }, index) => {
                    const statusKey = stageStates[key] || "idle";
                    const statusText = STATUS_LABELS[statusKey] || "Ready";
                    const isVisualDone = statusKey === "done";
                    const isVisualActive =
                        statusKey === "listening" ||
                        statusKey === "processing" ||
                        statusKey === "speaking";
                    const isVisualError = statusKey === "error";

                    return (
                        <React.Fragment key={key}>
                            <div
                                className={`pipeline-step ${
                                    isVisualActive
                                        ? "pipeline-step-active"
                                        : isVisualDone
                                        ? "pipeline-step-done"
                                        : isVisualError
                                        ? "pipeline-step-error"
                                        : ""
                                }`}
                            >
                                <div className="pipeline-icon-wrap">
                                    <span className="pipeline-num">{number}</span>
                                    <Icon size={16} />
                                </div>
                                <div className="pipeline-text">
                                    <span className="pipeline-name">{label}</span>
                                    <span className={`pipeline-status-badge status-${statusKey}`}>
                                        {statusText}
                                    </span>
                                </div>
                            </div>

                            {index < PIPELINE_STEPS.length - 1 && (
                                <div
                                    className={`pipeline-connector ${
                                        isVisualDone ? "pipeline-connector-done" : ""
                                    }`}
                                    aria-hidden="true"
                                />
                            )}
                        </React.Fragment>
                    );
                })}
            </div>
        </section>
    );
}
