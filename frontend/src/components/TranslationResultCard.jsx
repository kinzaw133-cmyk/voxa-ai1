import React from "react";
import { AlertTriangle, Copy, Languages, Pause, Play, RefreshCw, Square, Volume2 } from "lucide-react";

export default function TranslationResultCard({
    t,
    direction,
    sourceText,
    translatedText,
    translationEngine,
    translationError,
    isTranslating,
    playbackState,
    onCopy,
    onReplay,
    onPause,
    onResume,
    onStop,
    onTranslateAgain,
}) {
    const isUrduTarget = direction === "en-to-ur";
    const hasTranslation = Boolean(translatedText && translatedText.trim());
    const isSpeaking = playbackState === "speaking";
    const isPaused = playbackState === "paused";

    return (
        <section className="glass-card stage-card translation-card">
            <div className="stage-card-header">
                <div className="stage-icon-circle" aria-hidden="true">
                    <Languages size={19} />
                </div>
                <div className="stage-card-titles">
                    <h2 className="stage-card-title">{t.translationResultTitle}</h2>
                    <span className="stage-card-sub urdu-inline" dir="rtl">
                        {t.translationResultSub}
                    </span>
                </div>
                {translationEngine && !translationError && (
                    <span className="engine-badge" title={translationEngine}>
                        {translationEngine}
                    </span>
                )}
            </div>

            <div className="translation-output-well">
                {translationError ? (
                    <div className="error-callout" role="alert">
                        <AlertTriangle size={17} />
                        <span>{translationError}</span>
                    </div>
                ) : hasTranslation ? (
                    <div className="translated-content">
                        {sourceText && (
                            <p
                                className={
                                    isUrduTarget
                                        ? "translated-source-text"
                                        : "translated-source-urdu urdu-text"
                                }
                                dir={isUrduTarget ? "ltr" : "rtl"}
                            >
                                {sourceText}
                            </p>
                        )}
                        <p
                            className={
                                isUrduTarget
                                    ? "result-english-text urdu-text"
                                    : "result-english-text"
                            }
                            dir={isUrduTarget ? "rtl" : "ltr"}
                        >
                            {translatedText}
                        </p>
                    </div>
                ) : (
                    <p className="result-placeholder">
                        {isTranslating ? t.statusProcessing : t.englishEmptyHint}
                    </p>
                )}
            </div>

            <div className="translation-card-footer">
                <div className="translation-mini-actions">
                    {hasTranslation && (
                        <>
                            <button
                                type="button"
                                id="copy-translation-button"
                                className="mini-icon-btn"
                                onClick={onCopy}
                                title={t.copyBtn}
                                aria-label={t.copyBtn}
                            >
                                <Copy size={15} />
                            </button>
                            <button
                                type="button"
                                id="translate-again-button"
                                className="mini-icon-btn"
                                onClick={onTranslateAgain}
                                disabled={!sourceText.trim() || isTranslating}
                                title={t.translateAgainBtn}
                                aria-label={t.translateAgainBtn}
                            >
                                <RefreshCw size={15} className={isTranslating ? "spin" : ""} />
                            </button>
                        </>
                    )}
                </div>

                <div className="listen-group">
                    {isSpeaking && (
                        <button
                            type="button"
                            className="mini-icon-btn"
                            onClick={onPause}
                            title={t.pauseBtn}
                            aria-label={t.pauseBtn}
                        >
                            <Pause size={14} />
                        </button>
                    )}
                    {isPaused && (
                        <button
                            type="button"
                            className="mini-icon-btn"
                            onClick={onResume}
                            title={t.resumeBtn}
                            aria-label={t.resumeBtn}
                        >
                            <Play size={14} />
                        </button>
                    )}
                    {(isSpeaking || isPaused) && (
                        <button
                            type="button"
                            className="mini-icon-btn"
                            onClick={onStop}
                            title={t.stopPlaybackBtn}
                            aria-label={t.stopPlaybackBtn}
                        >
                            <Square size={13} />
                        </button>
                    )}

                    <button
                        type="button"
                        id="replay-audio-button"
                        className="btn-listen-pill"
                        onClick={onReplay}
                        disabled={!hasTranslation || isTranslating}
                    >
                        {isSpeaking ? <Volume2 size={15} /> : <Play size={14} fill="currentColor" />}
                        <span>{t.listenBtn}</span>
                    </button>
                </div>
            </div>
        </section>
    );
}
