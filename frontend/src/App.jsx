import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    ArrowLeftRight,
    ArrowRight,
    AudioWaveform,
    Clock,
    Cpu,
    Globe,
    Palette,
    Settings,
    Sliders,
    Sparkles,
    Volume2,
    Wand2,
    Zap,
} from "lucide-react";
import { SPEED_OPTIONS, TRAINED_GREETING_CARDS, TRANSLATIONS } from "./i18n";
import { PastelSwal, Toast } from "./utils/alerts";
import { getEnglishVoices, pickDefaultEnglishVoice } from "./utils/voices";
import PipelineBar from "./components/PipelineBar";
import VoiceInputCard from "./components/VoiceInputCard";
import TranslationResultCard from "./components/TranslationResultCard";
import VoiceLibraryPanel from "./components/VoiceLibraryPanel";
import SpeedAndPlaybackCard from "./components/SpeedAndPlaybackCard";
import QuickTestWords from "./components/QuickTestWords";
import HistoryLog from "./components/HistoryLog";

const HISTORY_STORAGE_KEY = "voxa_ai_translation_history_v1";
const PREFS_STORAGE_KEY = "voxa_ai_voice_prefs_v1";

function getCsrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta && meta.content && meta.content !== "NOTPROVIDED") {
        return meta.content;
    }
    const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : "";
}

function getSpeechRecognitionClass() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function loadSavedHistory() {
    try {
        const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function loadSavedPrefs() {
    try {
        const raw = localStorage.getItem(PREFS_STORAGE_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

export default function App({ openaiConfigured, openaiModel }) {
    const initialPrefs = useMemo(() => loadSavedPrefs(), []);
    const [uiLang, setUiLang] = useState(initialPrefs.uiLang === "ur" ? "ur" : "en");
    const [theme, setTheme] = useState(initialPrefs.theme === "pink" ? "pink" : "lavender");
    const [direction, setDirection] = useState(
        initialPrefs.direction === "en-to-ur" ? "en-to-ur" : "ur-to-en"
    );
    const t = TRANSLATIONS[uiLang];

    // Closed by default so the landing UI strictly matches the clean reference layout
    const [openDrawer, setOpenDrawer] = useState(null); // null | "pipeline" | "greetings" | "voices" | "history"

    const [inputText, setInputText] = useState("");
    const [sourceText, setSourceText] = useState("");
    const [translatedText, setTranslatedText] = useState("");
    const [translationEngine, setTranslationEngine] = useState("");
    const [translationError, setTranslationError] = useState("");

    const [isListening, setIsListening] = useState(false);
    const [isTranslating, setIsTranslating] = useState(false);
    const [playbackState, setPlaybackState] = useState("idle");
    const [audioLevels, setAudioLevels] = useState([]);
    const [hasSpeechActivity, setHasSpeechActivity] = useState(false);

    const [voices, setVoices] = useState([]);
    const [selectedVoiceUri, setSelectedVoiceUri] = useState(initialPrefs.voiceUri || "");
    const [speed, setSpeed] = useState(
        typeof initialPrefs.speed === "number" ? initialPrefs.speed : 1.0
    );
    const [voiceEnhancer, setVoiceEnhancer] = useState(
        typeof initialPrefs.voiceEnhancer === "boolean" ? initialPrefs.voiceEnhancer : true
    );
    const [history, setHistory] = useState(() => loadSavedHistory());

    const [stageStates, setStageStates] = useState({
        voiceInput: "ready",
        preprocessing: "idle",
        vectorization: "idle",
        aiModel: "idle",
        voiceOutput: "ready",
    });

    const recognitionRef = useRef(null);
    const latestTranscriptRef = useRef("");
    const activeUtteranceRef = useRef(null);
    const silenceTimerRef = useRef(null);
    const audioCtxRef = useRef(null);
    const mediaStreamRef = useRef(null);
    const rafRef = useRef(null);
    const speechDecayTimerRef = useRef(null);

    const clearSilenceTimer = useCallback(() => {
        if (silenceTimerRef.current) {
            clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = null;
        }
    }, []);

    const stopAudioMonitor = useCallback(() => {
        if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
        if (speechDecayTimerRef.current) {
            clearTimeout(speechDecayTimerRef.current);
            speechDecayTimerRef.current = null;
        }
        if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach((track) => track.stop());
            mediaStreamRef.current = null;
        }
        if (audioCtxRef.current) {
            audioCtxRef.current.close().catch(() => {});
            audioCtxRef.current = null;
        }
        setAudioLevels([]);
        setHasSpeechActivity(false);
    }, []);

    const startAudioMonitor = useCallback(async () => {
        if (
            typeof navigator === "undefined" ||
            !navigator.mediaDevices?.getUserMedia
        ) {
            return;
        }
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) {
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: voiceEnhancer,
                    autoGainControl: voiceEnhancer,
                },
            });
            if (!recognitionRef.current) {
                stream.getTracks().forEach((track) => track.stop());
                return;
            }

            mediaStreamRef.current = stream;
            const ctx = new AudioCtx();
            audioCtxRef.current = ctx;

            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            analyser.smoothingTimeConstant = 0.72;

            if (voiceEnhancer) {
                const highPass = ctx.createBiquadFilter();
                highPass.type = "highpass";
                highPass.frequency.value = 85;
                highPass.Q.value = 0.7;

                const clarityEq = ctx.createBiquadFilter();
                clarityEq.type = "peaking";
                clarityEq.frequency.value = 2500;
                clarityEq.Q.value = 1.1;
                clarityEq.gain.value = 4;

                const compressor = ctx.createDynamicsCompressor();
                compressor.threshold.value = -24;
                compressor.knee.value = 18;
                compressor.ratio.value = 4;
                compressor.attack.value = 0.004;
                compressor.release.value = 0.2;

                source.connect(highPass);
                highPass.connect(clarityEq);
                clarityEq.connect(compressor);
                compressor.connect(analyser);
            } else {
                source.connect(analyser);
            }

            const dataArray = new Uint8Array(analyser.frequencyBinCount);
            let lastFrame = 0;

            const sampleFrame = (now) => {
                if (!mediaStreamRef.current) {
                    return;
                }
                if (now - lastFrame >= 45) {
                    lastFrame = now;
                    analyser.getByteFrequencyData(dataArray);
                    const bars = [];
                    let total = 0;
                    const barCount = 11;
                    for (let i = 0; i < barCount; i += 1) {
                        const binIndex = Math.min(dataArray.length - 1, i + 1);
                        const norm = dataArray[binIndex] / 255;
                        bars.push(norm);
                        total += norm;
                    }
                    setAudioLevels(bars);
                    if (total / barCount > 0.08) {
                        setHasSpeechActivity(true);
                    }
                }
                rafRef.current = requestAnimationFrame(sampleFrame);
            };

            rafRef.current = requestAnimationFrame(sampleFrame);
        } catch {
            // SpeechRecognition still works without getUserMedia visual spectrum
        }
    }, [voiceEnhancer]);

    useEffect(() => {
        document.documentElement.setAttribute("data-theme", theme);
    }, [theme]);

    const refreshVoices = useCallback((showFeedback = false) => {
        const english = getEnglishVoices();
        setVoices(english);
        setSelectedVoiceUri((prevUri) => {
            if (prevUri && english.some((v) => v.uri === prevUri)) {
                return prevUri;
            }
            return pickDefaultEnglishVoice(english) || "";
        });
        if (showFeedback) {
            Toast.fire({
                icon: english.length > 0 ? "success" : "info",
                title:
                    english.length > 0
                        ? `Loaded ${english.length} English voices`
                        : "No English voices reported by browser yet",
            });
        }
    }, []);

    useEffect(() => {
        refreshVoices(false);
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
            const handleVoicesChanged = () => refreshVoices(false);
            window.speechSynthesis.addEventListener?.("voiceschanged", handleVoicesChanged);
            return () => {
                window.speechSynthesis.removeEventListener?.(
                    "voiceschanged",
                    handleVoicesChanged
                );
            };
        }
        return undefined;
    }, [refreshVoices]);

    useEffect(() => {
        try {
            localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
        } catch {
            // Ignore storage quota errors
        }
    }, [history]);

    useEffect(() => {
        try {
            localStorage.setItem(
                PREFS_STORAGE_KEY,
                JSON.stringify({
                    uiLang,
                    theme,
                    direction,
                    voiceUri: selectedVoiceUri,
                    speed,
                    voiceEnhancer,
                })
            );
        } catch {
            // Ignore storage errors
        }
    }, [uiLang, theme, direction, selectedVoiceUri, speed, voiceEnhancer]);

    useEffect(() => {
        return () => {
            clearSilenceTimer();
            stopAudioMonitor();
            recognitionRef.current?.abort?.();
            if (typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
            }
        };
    }, [clearSilenceTimer, stopAudioMonitor]);

    const selectedVoiceObj = useMemo(() => {
        return voices.find((v) => v.uri === selectedVoiceUri) || voices[0] || null;
    }, [voices, selectedVoiceUri]);

    const orbState = useMemo(() => {
        if (translationError) return "error";
        if (isListening) return "listening";
        if (isTranslating) return "processing";
        if (playbackState === "speaking") return "speaking";
        return "idle";
    }, [translationError, isListening, isTranslating, playbackState]);

    const speakText = useCallback(
        (textToSpeak, overrideVoiceUri = null, overrideSpeed = null) => {
            const cleanText = (textToSpeak || "").trim();
            if (!cleanText) {
                Toast.fire({
                    icon: "info",
                    title: "Speak or enter Urdu text to translate first",
                });
                return;
            }

            if (typeof window === "undefined" || !("speechSynthesis" in window)) {
                PastelSwal.fire({
                    icon: "warning",
                    title: "Speech Synthesis Unavailable",
                    text: "Your browser does not support English text-to-speech playback.",
                });
                return;
            }

            window.speechSynthesis.cancel();

            const chosenUri = overrideVoiceUri || selectedVoiceUri;
            const voiceItem =
                voices.find((v) => v.uri === chosenUri) ||
                voices.find((v) => v.name === chosenUri) ||
                selectedVoiceObj;

            const chosenRate =
                typeof overrideSpeed === "number" ? overrideSpeed : speed;

            const utterance = new SpeechSynthesisUtterance(cleanText);
            if (voiceItem?.voice) {
                utterance.voice = voiceItem.voice;
                utterance.lang = voiceItem.lang || "en-US";
            } else {
                utterance.lang = "en-US";
            }
            utterance.rate = Math.min(2.0, Math.max(0.5, chosenRate));
            utterance.pitch = voiceEnhancer ? 1.04 : 1.0;

            utterance.onstart = () => {
                setPlaybackState("speaking");
                setStageStates((prev) => ({ ...prev, voiceOutput: "speaking" }));
            };

            utterance.onpause = () => {
                setPlaybackState("paused");
                setStageStates((prev) => ({ ...prev, voiceOutput: "paused" }));
            };

            utterance.onresume = () => {
                setPlaybackState("speaking");
                setStageStates((prev) => ({ ...prev, voiceOutput: "speaking" }));
            };

            utterance.onend = () => {
                setPlaybackState("idle");
                activeUtteranceRef.current = null;
                setStageStates((prev) => ({ ...prev, voiceOutput: "done" }));
            };

            utterance.onerror = (event) => {
                setPlaybackState("idle");
                activeUtteranceRef.current = null;
                if (event.error === "interrupted" || event.error === "canceled") {
                    setStageStates((prev) => ({ ...prev, voiceOutput: "ready" }));
                    return;
                }
                setStageStates((prev) => ({ ...prev, voiceOutput: "error" }));
                PastelSwal.fire({
                    icon: "error",
                    title: "Voice Playback Error",
                    text: `Could not play audio (${event.error || "unknown error"}).`,
                });
            };

            activeUtteranceRef.current = utterance;
            setPlaybackState("speaking");
            setStageStates((prev) => ({ ...prev, voiceOutput: "speaking" }));
            window.speechSynthesis.speak(utterance);
        },
        [voices, selectedVoiceUri, selectedVoiceObj, speed]
    );

    const handlePreviewVoice = useCallback(
        (voiceUri) => {
            const voiceItem = voices.find((v) => v.uri === voiceUri);
            const sample = voiceItem
                ? `Hello! This is ${voiceItem.name} speaking at ${speed.toFixed(2)}x speed.`
                : "Hello! This is a voice preview from Voxa AI.";
            speakText(sample, voiceUri, speed);
        },
        [voices, speed, speakText]
    );

    const handlePause = () => {
        if ("speechSynthesis" in window && window.speechSynthesis.speaking) {
            window.speechSynthesis.pause();
            setPlaybackState("paused");
            setStageStates((prev) => ({ ...prev, voiceOutput: "paused" }));
        }
    };

    const handleResume = () => {
        if ("speechSynthesis" in window && window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
            setPlaybackState("speaking");
            setStageStates((prev) => ({ ...prev, voiceOutput: "speaking" }));
        }
    };

    const handleStopPlayback = () => {
        if ("speechSynthesis" in window) {
            window.speechSynthesis.cancel();
        }
        setPlaybackState("idle");
        setStageStates((prev) => ({ ...prev, voiceOutput: "ready" }));
    };

    const speakResultForDirection = useCallback(
        (englishToSpeak, urduToSpeak, dir) => {
            if (dir === "ur-to-en") {
                speakText(englishToSpeak);
                return;
            }

            // English -> Urdu: speak the English line using selected English voice & speed,
            // then speak Urdu aloud too if the browser has an Urdu SpeechSynthesis voice.
            const allVoices =
                typeof window !== "undefined" && "speechSynthesis" in window
                    ? window.speechSynthesis.getVoices() || []
                    : [];
            const urduVoice = allVoices.find((v) =>
                (v.lang || "").toLowerCase().startsWith("ur")
            );

            if (!urduVoice) {
                speakText(englishToSpeak);
                Toast.fire({
                    icon: "success",
                    title: "Translated to Urdu",
                });
                return;
            }

            if (typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
                const enUtterance = new SpeechSynthesisUtterance(englishToSpeak);
                if (selectedVoiceObj?.voice) {
                    enUtterance.voice = selectedVoiceObj.voice;
                    enUtterance.lang = selectedVoiceObj.lang || "en-US";
                } else {
                    enUtterance.lang = "en-US";
                }
                enUtterance.rate = Math.min(2.0, Math.max(0.5, speed));
                enUtterance.pitch = voiceEnhancer ? 1.04 : 1.0;

                const urUtterance = new SpeechSynthesisUtterance(urduToSpeak);
                urUtterance.voice = urduVoice;
                urUtterance.lang = urduVoice.lang || "ur-PK";
                urUtterance.rate = Math.min(2.0, Math.max(0.5, speed));
                urUtterance.pitch = voiceEnhancer ? 1.04 : 1.0;

                enUtterance.onstart = () => {
                    setPlaybackState("speaking");
                    setStageStates((prev) => ({ ...prev, voiceOutput: "speaking" }));
                };
                urUtterance.onend = () => {
                    setPlaybackState("idle");
                    activeUtteranceRef.current = null;
                    setStageStates((prev) => ({ ...prev, voiceOutput: "done" }));
                };
                urUtterance.onerror = () => {
                    setPlaybackState("idle");
                    activeUtteranceRef.current = null;
                };

                activeUtteranceRef.current = enUtterance;
                setPlaybackState("speaking");
                setStageStates((prev) => ({ ...prev, voiceOutput: "speaking" }));
                window.speechSynthesis.speak(enUtterance);
                window.speechSynthesis.speak(urUtterance);
            }
        },
        [speakText, selectedVoiceObj, speed]
    );

    const runTranslation = useCallback(
        async (textOverride = null, directionOverride = null) => {
            const activeDir = directionOverride || direction;
            const sourceLang = activeDir === "en-to-ur" ? "en" : "ur";
            const targetLang = activeDir === "en-to-ur" ? "ur" : "en";
            const inputVal = (textOverride !== null ? textOverride : inputText).trim();
            if (!inputVal) {
                Toast.fire({
                    icon: "info",
                    title:
                        sourceLang === "en"
                            ? "Speak or type English text first"
                            : "Speak or type Urdu text first",
                });
                return;
            }

            if (isListening && recognitionRef.current) {
                recognitionRef.current.stop();
            }

            setIsTranslating(true);
            setTranslationError("");
            setSourceText(inputVal);
            setStageStates({
                voiceInput: "done",
                preprocessing: "processing",
                vectorization: "processing",
                aiModel: "processing",
                voiceOutput: "ready",
            });

            try {
                const response = await fetch("/api/translate/", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "X-CSRFToken": getCsrfToken(),
                    },
                    body: JSON.stringify({
                        text: inputVal,
                        source_lang: sourceLang,
                        target_lang: targetLang,
                        enhance_voice: voiceEnhancer,
                    }),
                });

                const data = await response.json().catch(() => ({}));
                if (!response.ok) {
                    throw new Error(
                        data.error || `Translation failed with HTTP ${response.status}.`
                    );
                }

                const translated = (data.translated_text || data.english_text || "").trim();
                if (!translated) {
                    throw new Error("The translation backend returned an empty translation.");
                }

                setTranslatedText(translated);
                setTranslationEngine(data.engine || "");
                setTranslationError("");

                setStageStates({
                    voiceInput: "done",
                    preprocessing: "done",
                    vectorization: "done",
                    aiModel: "done",
                    voiceOutput: "ready",
                });

                const urduSide = data.urdu_text || (sourceLang === "ur" ? inputVal : translated);
                const englishSide =
                    data.english_text || (targetLang === "en" ? translated : inputVal);

                const newEntry = {
                    id: `hist-${Date.now()}`,
                    direction: activeDir,
                    urduText: urduSide,
                    englishText: englishSide,
                    voiceName: selectedVoiceObj?.name || "Default English Voice",
                    voiceUri: selectedVoiceUri,
                    speed,
                    engine: data.engine || "",
                    timestamp: new Date().toISOString(),
                };
                setHistory((prev) => [newEntry, ...prev].slice(0, 30));

                speakResultForDirection(englishSide, urduSide, activeDir);
            } catch (error) {
                const errMsg =
                    error.message ||
                    "Translation backend is unavailable. Configure OPENAI_API_KEY in .env.";
                setTranslatedText("");
                setTranslationEngine("");
                setTranslationError(errMsg);
                setStageStates((prev) => ({
                    ...prev,
                    preprocessing: "done",
                    vectorization: "done",
                    aiModel: "error",
                    voiceOutput: "idle",
                }));

                PastelSwal.fire({
                    icon: "error",
                    title: "Translation Unavailable",
                    text: errMsg,
                });
            } finally {
                setIsTranslating(false);
            }
        },
        [
            direction,
            inputText,
            isListening,
            selectedVoiceObj,
            selectedVoiceUri,
            speed,
            voiceEnhancer,
            speakResultForDirection,
        ]
    );

    const runTranslationRef = useRef(runTranslation);
    useEffect(() => {
        runTranslationRef.current = runTranslation;
    }, [runTranslation]);

    const handleToggleRecording = () => {
        if (isListening && recognitionRef.current) {
            clearSilenceTimer();
            recognitionRef.current.stop();
            return;
        }

        const SpeechRecognition = getSpeechRecognitionClass();
        if (!SpeechRecognition) {
            setStageStates((prev) => ({ ...prev, voiceInput: "error" }));
            PastelSwal.fire({
                icon: "warning",
                title: "Speech Recognition Unsupported",
                text: "Your browser doesn't support SpeechRecognition. Please use Google Chrome or Microsoft Edge, or click the keyboard icon to type Urdu.",
            });
            return;
        }

        if ("speechSynthesis" in window) {
            window.speechSynthesis.cancel();
            setPlaybackState("idle");
        }

        const recognition = new SpeechRecognition();
        const recognitionLocale = direction === "en-to-ur" ? "en-US" : "ur-PK";
        recognition.lang = recognitionLocale;
        recognition.interimResults = true;
        recognition.continuous = true;

        latestTranscriptRef.current = "";
        let hadError = false;

        recognition.onstart = () => {
            setIsListening(true);
            setTranslationError("");
            setHasSpeechActivity(false);
            setStageStates((prev) => ({
                ...prev,
                voiceInput: "listening",
            }));
            startAudioMonitor();
            Toast.fire({
                icon: "info",
                title:
                    direction === "en-to-ur"
                        ? "Listening in English... speak your full sentence"
                        : "Listening in Urdu... speak your full sentence",
            });
        };

        recognition.onspeechstart = () => {
            setHasSpeechActivity(true);
            clearSilenceTimer();
        };

        recognition.onsoundstart = () => {
            setHasSpeechActivity(true);
        };

        recognition.onresult = (event) => {
            let finalSegment = "";
            let interimSegment = "";
            for (let i = 0; i < event.results.length; i += 1) {
                const transcript = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    finalSegment += `${transcript} `;
                } else {
                    interimSegment += transcript;
                }
            }

            const combined = `${finalSegment}${interimSegment}`.trim();
            latestTranscriptRef.current = combined;
            setInputText(combined);
            setHasSpeechActivity(true);

            if (speechDecayTimerRef.current) {
                clearTimeout(speechDecayTimerRef.current);
            }
            speechDecayTimerRef.current = setTimeout(() => {
                if (!mediaStreamRef.current) {
                    setHasSpeechActivity(false);
                }
            }, 650);

            // Wait until the user finishes speaking before translating & speaking back
            clearSilenceTimer();
            const lastResult = event.results[event.results.length - 1];
            const waitMs = lastResult?.isFinal ? 1600 : 3200;
            if (combined) {
                silenceTimerRef.current = setTimeout(() => {
                    recognitionRef.current?.stop();
                }, waitMs);
            }
        };

        recognition.onerror = (event) => {
            hadError = true;
            clearSilenceTimer();
            stopAudioMonitor();
            setIsListening(false);
            recognitionRef.current = null;

            if (event.error === "aborted") {
                setStageStates((prev) => ({ ...prev, voiceInput: "ready" }));
                return;
            }

            setStageStates((prev) => ({ ...prev, voiceInput: "error" }));

            const map = {
                "not-allowed": {
                    icon: "error",
                    title: "Microphone Permission Denied",
                    text: "Please allow microphone access in your browser address bar and try again.",
                },
                "service-not-allowed": {
                    icon: "error",
                    title: "Microphone Access Blocked",
                    text: "Speech recognition is blocked by browser or system privacy settings.",
                },
                "no-speech": {
                    icon: "warning",
                    title: "No Speech Detected",
                    text: "No speech was heard. Tap the circle and speak clearly in Urdu.",
                },
                "audio-capture": {
                    icon: "error",
                    title: "No Microphone Found",
                    text: "No working microphone device was detected.",
                },
                "language-not-supported": {
                    icon: "warning",
                    title: "ur-PK Locale Not Supported",
                    text: "This browser does not support ur-PK speech recognition. Click the keyboard icon to type Urdu directly.",
                },
                network: {
                    icon: "error",
                    title: "Speech Network Error",
                    text: "Your browser's speech recognition service could not reach the network.",
                },
            };

            PastelSwal.fire(
                map[event.error] || {
                    icon: "error",
                    title: "Recording Error",
                    text: `Speech recognition error: ${event.error}`,
                }
            );
        };

        recognition.onend = () => {
            clearSilenceTimer();
            stopAudioMonitor();
            setIsListening(false);
            recognitionRef.current = null;
            if (!hadError) {
                setStageStates((prev) => ({ ...prev, voiceInput: "done" }));
                const captured = latestTranscriptRef.current.trim();
                if (captured) {
                    runTranslationRef.current(captured);
                }
            }
        };

        recognitionRef.current = recognition;
        try {
            recognition.start();
        } catch (err) {
            clearSilenceTimer();
            stopAudioMonitor();
            setIsListening(false);
            setStageStates((prev) => ({ ...prev, voiceInput: "error" }));
            PastelSwal.fire({
                icon: "error",
                title: "Could Not Start Microphone",
                text: err.message || "Unable to access microphone.",
            });
        }
    };

    const handleClearInput = () => {
        if (isListening && recognitionRef.current) {
            clearSilenceTimer();
            recognitionRef.current.stop();
        }
        handleStopPlayback();
        setInputText("");
        setSourceText("");
        setTranslatedText("");
        setTranslationEngine("");
        setTranslationError("");
        setStageStates({
            voiceInput: "ready",
            preprocessing: "idle",
            vectorization: "idle",
            aiModel: "idle",
            voiceOutput: "ready",
        });
    };

    const handleSwapDirection = () => {
        if (isListening || isTranslating) return;
        handleStopPlayback();
        const nextDir = direction === "ur-to-en" ? "en-to-ur" : "ur-to-en";
        setDirection(nextDir);
        setTranslationError("");
        if (translatedText) {
            const prevTranslated = translatedText;
            setInputText(prevTranslated);
            setSourceText(prevTranslated);
            setTranslatedText(sourceText || "");
        } else {
            setInputText("");
            setSourceText("");
        }
        Toast.fire({
            icon: "info",
            title:
                nextDir === "en-to-ur"
                    ? "Switched to English → Urdu"
                    : "Switched to Urdu → English",
        });
    };

    const handleCopyText = async (textToCopy) => {
        if (!textToCopy) return;
        try {
            await navigator.clipboard.writeText(textToCopy);
            Toast.fire({
                icon: "success",
                title: "Copied",
            });
        } catch {
            PastelSwal.fire({
                icon: "info",
                title: "Copy Text",
                text: textToCopy,
            });
        }
    };

    const handleSelectQuickWord = (item) => {
        handleStopPlayback();
        if (direction === "en-to-ur") {
            setInputText(item.english);
            runTranslation(item.english, "en-to-ur");
        } else {
            setInputText(item.urdu);
            runTranslation(item.urdu, "ur-to-en");
        }
    };

    const handleReplayHistoryEntry = (entry) => {
        const entryDir = entry.direction === "en-to-ur" ? "en-to-ur" : "ur-to-en";
        setDirection(entryDir);
        setInputText(entryDir === "en-to-ur" ? entry.englishText : entry.urduText);
        setSourceText(entryDir === "en-to-ur" ? entry.englishText : entry.urduText);
        setTranslatedText(entryDir === "en-to-ur" ? entry.urduText : entry.englishText);
        setTranslationEngine(entry.engine || "Saved History");
        setTranslationError("");
        if (entry.voiceUri && voices.some((v) => v.uri === entry.voiceUri)) {
            setSelectedVoiceUri(entry.voiceUri);
        }
        if (typeof entry.speed === "number") {
            setSpeed(entry.speed);
        }
        speakResultForDirection(entry.englishText, entry.urduText, entryDir);
    };

    const handleDeleteHistoryEntry = (id) => {
        setHistory((prev) => prev.filter((item) => item.id !== id));
    };

    const handleClearAllHistory = async () => {
        const confirm = await PastelSwal.fire({
            icon: "question",
            title: "Clear All Translation History?",
            text: "This removes all saved translations from browser storage.",
            showCancelButton: true,
            confirmButtonText: "Yes, clear all",
            cancelButtonText: "Cancel",
        });
        if (confirm.isConfirmed) {
            setHistory([]);
            Toast.fire({
                icon: "success",
                title: "History cleared",
            });
        }
    };

    const handleShowStatus = () => {
        const speechRecOk = Boolean(getSpeechRecognitionClass());
        const ttsOk = "speechSynthesis" in window;
        PastelSwal.fire({
            icon: "info",
            title: "Voxa AI — Settings & Status",
            html: `
                <div style="text-align:left; line-height:1.75; font-size:0.94rem;">
                    <div><strong>Theme:</strong> ${theme === "pink" ? "Pinkish Tone" : "Lavender Tone"}</div>
                    <div><strong>Direction:</strong> ${direction === "en-to-ur" ? "English → Urdu" : "Urdu → English"}</div>
                    <div><strong>AI Voice Enhancer:</strong> ${
                        voiceEnhancer
                            ? "Active (85Hz noise filter, +4dB clarity EQ, compressor & speech prosody)"
                            : "Off"
                    }</div>
                    <div><strong>Trained Greetings:</strong> ${TRAINED_GREETING_CARDS.length} bidirectional phrases</div>
                    <div><strong>AI Backend:</strong> ${
                        openaiConfigured
                            ? `OpenAI (${openaiModel})`
                            : "MyMemory Public API (add OPENAI_API_KEY in .env for OpenAI)"
                    }</div>
                    <div><strong>Voice Input (${direction === "en-to-ur" ? "en-US" : "ur-PK"}):</strong> ${
                        speechRecOk ? "Supported" : "Not supported in this browser"
                    }</div>
                    <div><strong>English Voices:</strong> ${
                        ttsOk ? `${voices.length} loaded` : "Not supported"
                    }</div>
                </div>
            `,
            confirmButtonText: "Close",
        });
    };

    const toggleDrawer = (name) => {
        setOpenDrawer((prev) => (prev === name ? null : name));
    };

    return (
        <div className={`page-shell theme-${theme}`}>
            {/* Floating 3D pastel spheres & flowing wave shapes matching mockup */}
            <div className="ambient-blob blob-one" aria-hidden="true" />
            <div className="ambient-blob blob-two" aria-hidden="true" />
            <div className="ambient-sphere sphere-top-left" aria-hidden="true" />
            <div className="ambient-sphere sphere-bottom-left" aria-hidden="true" />
            <div className="ambient-sphere sphere-small" aria-hidden="true" />
            <div className="ambient-sphere sphere-right" aria-hidden="true" />
            <svg
                className="bottom-waves-svg"
                viewBox="0 0 1440 260"
                preserveAspectRatio="none"
                aria-hidden="true"
            >
                <defs>
                    <linearGradient id="voxaWaveBack" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="var(--wave-back-1)" />
                        <stop offset="50%" stopColor="var(--wave-back-2)" />
                        <stop offset="100%" stopColor="var(--wave-back-3)" />
                    </linearGradient>
                    <linearGradient id="voxaWaveFront" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="var(--wave-front-1)" />
                        <stop offset="52%" stopColor="var(--wave-front-2)" />
                        <stop offset="100%" stopColor="var(--wave-front-3)" />
                    </linearGradient>
                </defs>
                <path
                    d="M0,120 C210,30 410,165 690,195 C970,225 1190,75 1440,125 L1440,260 L0,260 Z"
                    fill="url(#voxaWaveBack)"
                />
                <path
                    d="M0,175 C250,85 450,235 760,225 C1070,215 1230,115 1440,165 L1440,260 L0,260 Z"
                    fill="url(#voxaWaveFront)"
                />
            </svg>

            <div className="dashboard-container">
                {/* Top Pill Header Bar */}
                <header className="glass-pill top-navbar">
                    <div className="brand-group">
                        <span className="brand-wave-icon" aria-hidden="true">
                            <AudioWaveform size={22} />
                        </span>
                        <span className="brand-title">{t.appName}</span>
                        <span className="brand-divider">|</span>
                        <span className="brand-subtitle">{t.appTopSubtitle}</span>
                    </div>

                    <div className="navbar-controls">
                        <div className="pill-switcher" role="group" aria-label="Color theme">
                            <Palette size={13} className="switcher-icon" />
                            <button
                                type="button"
                                className={`switcher-btn ${
                                    theme === "lavender" ? "switcher-btn-active" : ""
                                }`}
                                onClick={() => setTheme("lavender")}
                            >
                                {t.themeLavender}
                            </button>
                            <button
                                type="button"
                                className={`switcher-btn ${
                                    theme === "pink" ? "switcher-btn-active" : ""
                                }`}
                                onClick={() => setTheme("pink")}
                            >
                                {t.themePink}
                            </button>
                        </div>

                        <div className="pill-switcher" role="group" aria-label="Interface language">
                            <Globe size={13} className="switcher-icon" />
                            <button
                                type="button"
                                className={`switcher-btn ${
                                    uiLang === "en" ? "switcher-btn-active" : ""
                                }`}
                                onClick={() => setUiLang("en")}
                            >
                                English
                            </button>
                            <button
                                type="button"
                                className={`switcher-btn urdu-inline ${
                                    uiLang === "ur" ? "switcher-btn-active" : ""
                                }`}
                                onClick={() => setUiLang("ur")}
                            >
                                اردو
                            </button>
                        </div>

                        <button
                            type="button"
                            className="gear-btn"
                            onClick={handleShowStatus}
                            title={t.statusBtnTitle}
                            aria-label={t.statusBtnTitle}
                        >
                            <Settings size={17} />
                        </button>
                    </div>
                </header>

                {/* Hero Title */}
                <div className="hero-banner">
                    <h1 className="hero-title">
                        Voxa <span className="hero-accent">AI</span>
                        <svg
                            className="hero-rays"
                            viewBox="0 0 30 30"
                            width="26"
                            height="26"
                            fill="none"
                            aria-hidden="true"
                        >
                            <path
                                d="M6 20L14 10M11 23L24 19M4 12L9 4"
                                stroke="currentColor"
                                strokeWidth="2.8"
                                strokeLinecap="round"
                            />
                        </svg>
                    </h1>
                    <p className="hero-tagline">{t.heroTagline}</p>
                </div>

                {/* Main Two-Card Stage */}
                <main className="translator-stage">
                    <VoiceInputCard
                        t={t}
                        direction={direction}
                        onSwapDirection={handleSwapDirection}
                        inputText={inputText}
                        onInputTextChange={setInputText}
                        isListening={isListening}
                        isTranslating={isTranslating}
                        orbState={orbState}
                        audioLevels={audioLevels}
                        hasSpeechActivity={hasSpeechActivity}
                        onToggleRecording={handleToggleRecording}
                        onTranslate={() => runTranslation(null)}
                        onClear={handleClearInput}
                    />

                    <div className="stage-connector-col">
                        <button
                            type="button"
                            className="stage-arrow-btn"
                            onClick={() => runTranslation(null)}
                            disabled={isTranslating}
                            title={t.translateBtn}
                            aria-label={t.translateBtn}
                        >
                            <ArrowRight size={18} />
                        </button>
                        <button
                            type="button"
                            className="stage-swap-btn"
                            onClick={handleSwapDirection}
                            disabled={isListening || isTranslating}
                            title={t.switchDirectionTitle}
                            aria-label={t.switchDirectionTitle}
                        >
                            <ArrowLeftRight size={14} />
                        </button>
                    </div>

                    <TranslationResultCard
                        t={t}
                        direction={direction}
                        sourceText={sourceText}
                        translatedText={translatedText}
                        translationEngine={translationEngine}
                        translationError={translationError}
                        isTranslating={isTranslating}
                        playbackState={playbackState}
                        onCopy={() => handleCopyText(translatedText)}
                        onReplay={() => {
                            const enSide =
                                direction === "en-to-ur" ? sourceText : translatedText;
                            const urSide =
                                direction === "en-to-ur" ? translatedText : sourceText;
                            speakResultForDirection(enSide, urSide, direction);
                        }}
                        onPause={handlePause}
                        onResume={handleResume}
                        onStop={handleStopPlayback}
                        onTranslateAgain={() => runTranslation(sourceText || inputText)}
                    />
                </main>

                {/* Floating Voice & Speed Pill Bar */}
                <div className="glass-pill quick-controls-pill-bar">
                    <div className="quick-control-item">
                        <Volume2 size={15} className="inline-icon" />
                        <span className="quick-control-label">{t.quickBarVoice}</span>
                        <select
                            className="quick-select"
                            value={selectedVoiceUri}
                            onChange={(e) => setSelectedVoiceUri(e.target.value)}
                            aria-label={t.selectVoiceTitle}
                        >
                            {voices.length === 0 ? (
                                <option value="">Default English Voice</option>
                            ) : (
                                <optgroup label={`${voices.length} English voices available`}>
                                    {voices.map((v) => (
                                        <option key={v.uri} value={v.uri}>
                                            {v.name} ({v.lang})
                                        </option>
                                    ))}
                                </optgroup>
                            )}
                        </select>
                    </div>

                    <div className="quick-bar-divider" aria-hidden="true" />

                    <div className="quick-control-item">
                        <Zap size={14} className="inline-icon" />
                        <span className="quick-control-label">{t.quickBarSpeed}</span>
                        <select
                            className="quick-select quick-select-sm"
                            value={speed}
                            onChange={(e) => setSpeed(parseFloat(e.target.value))}
                            aria-label={t.voiceSpeedTitle}
                        >
                            {SPEED_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="quick-bar-divider" aria-hidden="true" />

                    <button
                        type="button"
                        id="voice-enhancer-toggle"
                        className={`enhance-pill-btn ${
                            voiceEnhancer ? "enhance-pill-btn-on" : ""
                        }`}
                        onClick={() => {
                            const next = !voiceEnhancer;
                            setVoiceEnhancer(next);
                            Toast.fire({
                                icon: next ? "success" : "info",
                                title: next
                                    ? "AI Voice Enhancer active (noise cut + vocal clarity)"
                                    : "AI Voice Enhancer off",
                            });
                        }}
                        aria-pressed={voiceEnhancer}
                    >
                        <Wand2 size={14} />
                        <span>
                            {t.quickBarEnhance}: {voiceEnhancer ? "On" : "Off"}
                        </span>
                    </button>
                </div>

                {/* Bottom Waveform Divider & Tagline */}
                <footer className="app-footer-block">
                    <div className="footer-divider-row" aria-hidden="true">
                        <span className="footer-line" />
                        <AudioWaveform size={18} className="inline-icon" />
                        <span className="footer-line" />
                    </div>
                    <p className="footer-tagline">{t.footerTagline}</p>

                    <div className="drawer-triggers" role="tablist" aria-label="Translator tools">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={openDrawer === "greetings"}
                            className={`drawer-trigger-pill ${
                                openDrawer === "greetings" ? "drawer-trigger-active" : ""
                            }`}
                            onClick={() => toggleDrawer("greetings")}
                        >
                            <Sparkles size={13} />
                            <span>
                                {t.tabGreetings} ({TRAINED_GREETING_CARDS.length})
                            </span>
                        </button>

                        <button
                            type="button"
                            role="tab"
                            aria-selected={openDrawer === "voices"}
                            className={`drawer-trigger-pill ${
                                openDrawer === "voices" ? "drawer-trigger-active" : ""
                            }`}
                            onClick={() => toggleDrawer("voices")}
                        >
                            <Sliders size={13} />
                            <span>{t.tabVoices}</span>
                        </button>

                        <button
                            type="button"
                            role="tab"
                            aria-selected={openDrawer === "pipeline"}
                            className={`drawer-trigger-pill ${
                                openDrawer === "pipeline" ? "drawer-trigger-active" : ""
                            }`}
                            onClick={() => toggleDrawer("pipeline")}
                        >
                            <Cpu size={13} />
                            <span>{t.tabPipeline}</span>
                        </button>

                        <button
                            type="button"
                            role="tab"
                            aria-selected={openDrawer === "history"}
                            className={`drawer-trigger-pill ${
                                openDrawer === "history" ? "drawer-trigger-active" : ""
                            }`}
                            onClick={() => toggleDrawer("history")}
                        >
                            <Clock size={13} />
                            <span>
                                {t.tabHistory}
                                {history.length > 0 ? ` (${history.length})` : ""}
                            </span>
                        </button>
                    </div>
                </footer>

                {/* Expandable Secondary Panel (only shown when user opens a tool pill) */}
                {openDrawer === "pipeline" && <PipelineBar stageStates={stageStates} />}

                {openDrawer === "greetings" && (
                    <section className="glass-card drawer-panel">
                        <QuickTestWords
                            t={t}
                            lang={uiLang}
                            onSelectQuickWord={handleSelectQuickWord}
                        />
                    </section>
                )}

                {openDrawer === "voices" && (
                    <section className="glass-card drawer-panel">
                        <div className="voices-speed-split">
                            <VoiceLibraryPanel
                                t={t}
                                voices={voices}
                                selectedVoiceUri={selectedVoiceUri}
                                onSelectVoice={setSelectedVoiceUri}
                                onPreviewVoice={handlePreviewVoice}
                                onRefreshVoices={() => refreshVoices(true)}
                            />
                            <SpeedAndPlaybackCard
                                t={t}
                                speed={speed}
                                onSpeedChange={setSpeed}
                                playbackState={playbackState}
                                hasTextToSpeak={Boolean(translatedText && translatedText.trim())}
                                onTestAndSpeak={() => {
                                    const enSide =
                                        direction === "en-to-ur" ? sourceText : translatedText;
                                    const urSide =
                                        direction === "en-to-ur" ? translatedText : sourceText;
                                    speakResultForDirection(enSide, urSide, direction);
                                }}
                                onPause={handlePause}
                                onResume={handleResume}
                                onStop={handleStopPlayback}
                            />
                        </div>
                    </section>
                )}

                {openDrawer === "history" && (
                    <section className="glass-card drawer-panel">
                        <HistoryLog
                            t={t}
                            history={history}
                            onReplayEntry={handleReplayHistoryEntry}
                            onCopyEntry={(entry) => handleCopyText(entry.englishText)}
                            onDeleteEntry={handleDeleteHistoryEntry}
                            onClearAll={handleClearAllHistory}
                        />
                    </section>
                )}
            </div>
        </div>
    );
}
