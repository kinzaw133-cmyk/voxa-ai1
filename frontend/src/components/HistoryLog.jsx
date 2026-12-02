import React from "react";
import { Copy, Trash2, Volume2 } from "lucide-react";

function formatTimestamp(isoString) {
    try {
        return new Date(isoString).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
        });
    } catch {
        return isoString;
    }
}

export default function HistoryLog({
    t,
    history,
    onReplayEntry,
    onCopyEntry,
    onDeleteEntry,
    onClearAll,
}) {
    return (
        <div className="panel-body">
            {history.length > 0 && (
                <div className="panel-top-row">
                    <span className="panel-hint">{history.length} saved</span>
                    <button
                        type="button"
                        id="clear-history-button"
                        className="btn btn-ghost btn-sm"
                        onClick={onClearAll}
                    >
                        <Trash2 size={14} />
                        <span>{t.clearAllHistory}</span>
                    </button>
                </div>
            )}

            {history.length === 0 ? (
                <div className="history-empty">{t.historyEmpty}</div>
            ) : (
                <div className="history-list">
                    {history.map((entry) => (
                        <article key={entry.id} className="history-item">
                            <div className="history-texts">
                                <p className="history-urdu urdu-text" dir="rtl">
                                    {entry.urduText}
                                </p>
                                <p className="history-english" dir="ltr">
                                    {entry.englishText}
                                </p>
                                <div className="history-meta">
                                    <span>{entry.voiceName || "Default English Voice"}</span>
                                    <span>•</span>
                                    <span>{Number(entry.speed || 1).toFixed(2)}x</span>
                                    <span>•</span>
                                    <span>{formatTimestamp(entry.timestamp)}</span>
                                </div>
                            </div>

                            <div className="history-actions">
                                <button
                                    type="button"
                                    className="icon-btn"
                                    onClick={() => onReplayEntry(entry)}
                                    aria-label={t.listenBtn}
                                    title={t.listenBtn}
                                >
                                    <Volume2 size={16} />
                                </button>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    onClick={() => onCopyEntry(entry)}
                                    aria-label={t.copyBtn}
                                    title={t.copyBtn}
                                >
                                    <Copy size={16} />
                                </button>
                                <button
                                    type="button"
                                    className="icon-btn icon-btn-danger"
                                    onClick={() => onDeleteEntry(entry.id)}
                                    aria-label="Delete entry"
                                    title="Delete"
                                >
                                    <Trash2 size={16} />
                                </button>
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </div>
    );
}
