import React, { useState } from "react";
import { ArrowLeftRight, Eraser, Keyboard, Languages, Loader2, Mic } from "lucide-react";
import AnimatedOrb from "./AnimatedOrb";
import ListeningGraph from "./ListeningGraph";

export default function VoiceInputCard({
    t,
    direction,
    onSwapDirection,
    inputText,
    onInputTextChange,
    isListening,
    isTranslating,
    orbState,
    audioLevels,
    hasSpeechActivity,
    onToggleRecording,
    onTranslate,
    onClear,
}) {
    const [showEditor, setShowEditor] = useState(false);
    const isUrduInput = direction === "ur-to-en";
    const hasText = Boolean(inputText && inputText.trim());
    const editorVisible = showEditor || hasText || isListening;

    return (
        <section className="glass-card stage-card voice-input-card">
            <div className="stage-card-header">
                <div className="stage-icon-circle" aria-hidden="true">
                    <Mic size={19} />
                </div>
                <div className="stage-card-titles">
                    <h2 className="stage-card-title">
                        {isUrduInput ? t.voiceInputTitle : t.voiceInputTitleEn}
                    </h2>
                    <span className="stage-card-sub urdu-inline" dir="rtl">
                        {isUrduInput ? t.voiceInputSub : t.voiceInputSubEn}
                    </span>
                </div>
                <button
                    type="button"
                    className="direction-chip-btn"
                    onClick={onSwapDirection}
                    disabled={isListening || isTranslating}
                    title={t.switchDirectionTitle}
                >
                    <ArrowLeftRight size={13} />
                    <span>{isUrduInput ? "UR → EN" : "EN → UR"}</span>
                </button>
                <button
                    type="button"
                    className="mini-icon-btn"
                    onClick={() => setShowEditor((prev) => !prev)}
                    title={t.typeUrduToggle}
                    aria-label={t.typeUrduToggle}
                >
                    <Keyboard size={15} />
                </button>
            </div>

            <div className="orb-container">
                <AnimatedOrb
                    state={orbState}
                    onClick={onToggleRecording}
                    disabled={isTranslating}
                    ariaLabel={isListening ? t.stopRecording : t.startRecording}
                />
                <ListeningGraph
                    isListening={isListening}
                    levels={audioLevels}
                    hasSpeechActivity={hasSpeechActivity}
                />
                <p className="orb-cta-text">
                    {isListening
                        ? t.voiceInputOrbStopCta
                        : isTranslating
                        ? t.statusProcessing
                        : t.voiceInputOrbCta}
                </p>
            </div>

            {editorVisible && (
                <div className="inline-urdu-drawer">
                    <textarea
                        id="urdu-input"
                        className={isUrduInput ? "urdu-textarea urdu-text" : "urdu-textarea"}
                        dir={isUrduInput ? "rtl" : "ltr"}
                        rows={2}
                        value={inputText}
                        onChange={(e) => onInputTextChange(e.target.value)}
                        placeholder={isUrduInput ? t.urduPlaceholder : t.englishInputPlaceholder}
                        disabled={isTranslating}
                        aria-label={isUrduInput ? t.voiceInputTitle : t.voiceInputTitleEn}
                    />
                    <div className="inline-editor-actions">
                        <button
                            type="button"
                            id="translate-button"
                            className="btn btn-soft btn-sm"
                            onClick={onTranslate}
                            disabled={isTranslating || !hasText}
                        >
                            {isTranslating ? (
                                <Loader2 size={14} className="spin" />
                            ) : (
                                <Languages size={14} />
                            )}
                            <span>{t.translateBtn}</span>
                        </button>
                        {hasText && (
                            <button
                                type="button"
                                id="clear-input-button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => {
                                    onClear();
                                    setShowEditor(false);
                                }}
                                disabled={isTranslating}
                            >
                                <Eraser size={14} />
                                <span>{t.clearBtn}</span>
                            </button>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}
