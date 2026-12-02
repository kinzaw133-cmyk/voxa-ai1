const MALE_HINTS = [
    "male",
    "david",
    "mark",
    "guy",
    "christopher",
    "daniel",
    "george",
    "ryan",
    "andrew",
    "brian",
    "eric",
    "steffan",
    "roger",
    "alex",
    "fred",
    "oliver",
    "arthur",
    "tom",
    "rishi",
    "liam",
];

const FEMALE_HINTS = [
    "female",
    "zira",
    "hazel",
    "susan",
    "jenny",
    "aria",
    "ana",
    "emma",
    "michelle",
    "libby",
    "maisie",
    "sonia",
    "samantha",
    "victoria",
    "karen",
    "moira",
    "tessa",
    "fiona",
    "serena",
    "kate",
    "clara",
    "natasha",
    "neerja",
    "ava",
];

const PRIORITY_VOICE_NAMES = [
    "google uk english male",
    "google us english",
    "microsoft david",
    "microsoft mark",
    "microsoft zira",
];

export function inferVoiceGender(voiceName) {
    const lower = (voiceName || "").toLowerCase();
    if (FEMALE_HINTS.some((hint) => lower.includes(hint))) {
        return "female";
    }
    if (MALE_HINTS.some((hint) => lower.includes(hint))) {
        return "male";
    }
    return null;
}

export function inferAccentCategory(lang, voiceName) {
    const normalizedLang = (lang || "").toLowerCase();
    const normalizedName = (voiceName || "").toLowerCase();

    if (
        normalizedLang.includes("en-gb") ||
        normalizedLang.includes("en_gb") ||
        normalizedName.includes("uk english") ||
        normalizedName.includes("united kingdom") ||
        normalizedName.includes("british")
    ) {
        return {
            key: "british",
            label: "British English",
        };
    }

    if (
        normalizedLang.includes("en-us") ||
        normalizedLang.includes("en_us") ||
        normalizedName.includes("us english") ||
        normalizedName.includes("united states") ||
        normalizedName.includes("american")
    ) {
        return {
            key: "american",
            label: "American English",
        };
    }

    return {
        key: "other",
        label: `Other English (${lang || "en"})`,
    };
}

function getPriorityRank(voiceName) {
    const lower = (voiceName || "").toLowerCase();
    const index = PRIORITY_VOICE_NAMES.findIndex((prefix) => lower.includes(prefix));
    return index === -1 ? 999 : index;
}

export function getEnglishVoices() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        return [];
    }

    const rawVoices = window.speechSynthesis.getVoices() || [];
    const englishOnly = rawVoices.filter((voice) =>
        (voice.lang || "").toLowerCase().startsWith("en")
    );

    return englishOnly
        .map((voice) => {
            const accent = inferAccentCategory(voice.lang, voice.name);
            const gender = inferVoiceGender(voice.name);
            return {
                voice,
                uri: voice.voiceURI || `${voice.name}-${voice.lang}`,
                name: voice.name,
                lang: voice.lang,
                isLocal: voice.localService,
                gender,
                accentKey: accent.key,
                accentLabel: accent.label,
                priority: getPriorityRank(voice.name),
            };
        })
        .sort((a, b) => {
            if (a.priority !== b.priority) {
                return a.priority - b.priority;
            }
            return a.name.localeCompare(b.name);
        });
}

export function pickDefaultEnglishVoice(voices) {
    if (!voices || voices.length === 0) {
        return null;
    }
    const prioritized = voices.find((v) => v.priority < 999);
    if (prioritized) {
        return prioritized.uri;
    }
    const defaultFlag = voices.find((v) => v.voice.default);
    return (defaultFlag || voices[0]).uri;
}
