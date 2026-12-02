import React, { useMemo, useState } from "react";
import { Check, ChevronDown, Play, RefreshCw, Volume2 } from "lucide-react";

const CATEGORY_KEYS = ["all", "male", "female", "british", "american", "other"];

export default function VoiceLibraryPanel({
    t,
    voices,
    selectedVoiceUri,
    onSelectVoice,
    onPreviewVoice,
    onRefreshVoices,
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [activeCategory, setActiveCategory] = useState("all");

    const selectedVoice = useMemo(() => {
        return voices.find((v) => v.uri === selectedVoiceUri) || voices[0] || null;
    }, [voices, selectedVoiceUri]);

    const counts = useMemo(() => {
        return {
            all: voices.length,
            male: voices.filter((v) => v.gender === "male").length,
            female: voices.filter((v) => v.gender === "female").length,
            british: voices.filter((v) => v.accentKey === "british").length,
            american: voices.filter((v) => v.accentKey === "american").length,
            other: voices.filter((v) => v.accentKey === "other").length,
        };
    }, [voices]);

    const filteredVoices = useMemo(() => {
        if (activeCategory === "all") return voices;
        if (activeCategory === "male") return voices.filter((v) => v.gender === "male");
        if (activeCategory === "female") return voices.filter((v) => v.gender === "female");
        return voices.filter((v) => v.accentKey === activeCategory);
    }, [voices, activeCategory]);

    return (
        <div className="voice-library-inner">
            <div className="panel-top-row">
                <div className="voice-header-group">
                    <h3 className="subsection-title">{t.selectVoiceTitle}</h3>
                    <span className="voice-count-pill">
                        {voices.length} {voices.length === 1 ? "voice" : "voices"} available
                    </span>
                </div>
                <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={onRefreshVoices}
                >
                    <RefreshCw size={14} />
                    <span>{t.refreshVoices}</span>
                </button>
            </div>

            {voices.length === 0 ? (
                <div className="empty-voices-box">{t.noVoicesFound}</div>
            ) : (
                <div className="voice-picker-wrapper">
                    <div className="voice-selector-bar">
                        <button
                            type="button"
                            className="voice-selector-trigger"
                            onClick={() => setIsOpen((prev) => !prev)}
                            aria-expanded={isOpen}
                        >
                            <div className="voice-trigger-left">
                                <Volume2 size={16} className="inline-icon" />
                                <div className="voice-trigger-text">
                                    <span className="voice-trigger-name">
                                        {selectedVoice
                                            ? selectedVoice.name
                                            : "Choose an English voice"}
                                    </span>
                                    {selectedVoice && (
                                        <span className="voice-trigger-sub">
                                            {selectedVoice.accentLabel}
                                            {selectedVoice.gender
                                                ? ` • ${
                                                      selectedVoice.gender === "male"
                                                          ? t.maleLabel
                                                          : t.femaleLabel
                                                  }`
                                                : ""}
                                        </span>
                                    )}
                                </div>
                            </div>

                            <span className="voice-trigger-right">
                                <span className="voice-trigger-cta">
                                    {isOpen ? "Hide" : `Select (${voices.length})`}
                                </span>
                                <ChevronDown
                                    size={16}
                                    className={isOpen ? "chevron-open" : ""}
                                />
                            </span>
                        </button>

                        {selectedVoice && (
                            <button
                                type="button"
                                className="btn btn-soft btn-sm"
                                onClick={() => onPreviewVoice(selectedVoice.uri)}
                                title={t.previewBtn}
                            >
                                <Play size={13} />
                                <span>{t.previewBtn}</span>
                            </button>
                        )}
                    </div>

                    {isOpen && (
                        <div className="voice-dropdown-panel">
                            <div
                                className="voice-categories"
                                role="tablist"
                                aria-label={t.selectVoiceTitle}
                            >
                                {CATEGORY_KEYS.map((key) => (
                                    <button
                                        key={key}
                                        type="button"
                                        role="tab"
                                        aria-selected={activeCategory === key}
                                        className={`category-pill ${
                                            activeCategory === key
                                                ? "category-pill-active"
                                                : ""
                                        }`}
                                        onClick={() => setActiveCategory(key)}
                                    >
                                        <span>{t.categories[key]}</span>
                                        <span className="category-count">{counts[key]}</span>
                                    </button>
                                ))}
                            </div>

                            {filteredVoices.length === 0 ? (
                                <div className="empty-voices-box">
                                    No voices in "{t.categories[activeCategory]}".
                                </div>
                            ) : (
                                <ul className="voice-options-list" role="listbox">
                                    {filteredVoices.map((item) => {
                                        const isSelected = item.uri === selectedVoiceUri;
                                        const genderText =
                                            item.gender === "male"
                                                ? t.maleLabel
                                                : item.gender === "female"
                                                ? t.femaleLabel
                                                : null;

                                        return (
                                            <li
                                                key={item.uri}
                                                role="option"
                                                aria-selected={isSelected}
                                                className={`voice-option-row ${
                                                    isSelected
                                                        ? "voice-option-row-selected"
                                                        : ""
                                                }`}
                                                onClick={() => {
                                                    onSelectVoice(item.uri);
                                                    setIsOpen(false);
                                                }}
                                            >
                                                <div className="voice-option-main">
                                                    <span className="voice-option-check">
                                                        {isSelected && <Check size={14} />}
                                                    </span>
                                                    <span className="voice-option-name">
                                                        {item.name}
                                                    </span>
                                                </div>

                                                <div className="voice-option-meta">
                                                    {genderText && (
                                                        <span className="voice-option-tag">
                                                            {genderText}
                                                        </span>
                                                    )}
                                                    <span className="voice-option-lang">
                                                        {item.lang}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        className="btn-preview-inline"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            onSelectVoice(item.uri);
                                                            onPreviewVoice(item.uri);
                                                        }}
                                                        title={t.previewBtn}
                                                        aria-label={`${t.previewBtn} ${item.name}`}
                                                    >
                                                        <Play size={12} />
                                                    </button>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
