import React, { useState } from "react";
import { ChevronDown, ChevronUp, Volume2 } from "lucide-react";
import { TRAINED_GREETING_CARDS } from "../i18n";

export default function QuickTestWords({ t, lang, onSelectQuickWord }) {
    const [showAll, setShowAll] = useState(false);
    const visibleCards = showAll
        ? TRAINED_GREETING_CARDS
        : TRAINED_GREETING_CARDS.slice(0, 4);

    return (
        <div className="panel-body">
            <div className="panel-top-row">
                <p className="panel-hint">{t.quickTestSubtitle}</p>
                <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowAll((prev) => !prev)}
                >
                    {showAll ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    <span>{showAll ? t.showLessGreetings : t.showAllGreetings}</span>
                </button>
            </div>

            <div className="quick-test-grid">
                {visibleCards.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        className="quick-word-item"
                        onClick={() => onSelectQuickWord(item)}
                    >
                        <div className="quick-word-top">
                            <span className="quick-category-tag">
                                {lang === "ur" ? item.categoryUr : item.categoryEn}
                            </span>
                            <Volume2 size={15} className="quick-speak-icon" />
                        </div>
                        <div className="quick-word-urdu urdu-text" dir="rtl">
                            {item.urdu}
                        </div>
                        <div className="quick-word-english" dir="ltr">
                            {item.english}
                        </div>
                    </button>
                ))}
            </div>
        </div>
    );
}
