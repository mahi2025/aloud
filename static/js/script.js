// =====================================
// READALOUD AI TTS - SPA
// =====================================

const textInput = document.getElementById("textInput");
const languageSelect = document.getElementById("languageSelect");
const genderSelect = document.getElementById("genderSelect");
const speedRange = document.getElementById("speedRange");
const speedValue = document.getElementById("speedValue");
const pitchRange = document.getElementById("pitchRange");
const pitchValue = document.getElementById("pitchValue");
const resetSlidersBtn = document.getElementById("resetSlidersBtn");
const selectedVoiceLabel = document.getElementById("selectedVoiceLabel");

const generateBtn = document.getElementById("generateBtn");
const statusMessage = document.getElementById("statusMessage");

const audioResult = document.getElementById("audioResult");
const audioResultTitle = document.getElementById("audioResultTitle");
const audioPlayer = document.getElementById("audioPlayer");
const downloadBtn = document.getElementById("downloadBtn");

const historyList = document.getElementById("historyList");
const historySearch = document.getElementById("historySearch");
const historyLanguageFilter = document.getElementById("historyLanguageFilter");

let allHistoryItems = [];


// =====================================
// AVAILABLE VOICES
// =====================================

const voices = {
    en: {
        Male: {
            name: "en-US-GuyNeural",
            label: "English Male Voice"
        },
        Female: {
            name: "en-US-JennyNeural",
            label: "English Female Voice"
        }
    },

    am: {
        Male: {
            name: "am-ET-AmehaNeural",
            label: "Amharic Male Voice"
        },
        Female: {
            name: "am-ET-MekdesNeural",
            label: "Amharic Female Voice"
        }
    }
};


// =====================================
// FORMAT HELPERS
// =====================================

function formatSpeed(rawValue) {
    const number = Number(rawValue) || 0;
    return `${number >= 0 ? "+" : ""}${number}%`;
}

function formatPitch(rawValue) {
    const number = Number(rawValue) || 0;
    return `${number >= 0 ? "+" : ""}${number}Hz`;
}

const speedChips = document.querySelectorAll(".speed-chip");
const speedNormalLabel = document.getElementById("speedNormalLabel");
const pitchNormalLabel = document.getElementById("pitchNormalLabel");

function updateSliders() {
    const speedNum = Number(speedRange.value) || 0;
    const pitchNum = Number(pitchRange.value) || 0;

    speedValue.textContent = formatSpeed(speedNum);
    pitchValue.textContent = formatPitch(pitchNum);

    speedNormalLabel.classList.toggle("is-normal", speedNum === 0);
    pitchNormalLabel.classList.toggle("is-normal", pitchNum === 0);

    speedChips.forEach(chip => {
        const isActive = Number(chip.dataset.speed) === speedNum;
        chip.classList.toggle("active", isActive);
        chip.setAttribute("aria-pressed", String(isActive));
    });
}

speedChips.forEach(chip => {
    chip.addEventListener("click", () => {
        speedRange.value = chip.dataset.speed;
        updateSliders();
    });
});

speedRange.addEventListener("input", updateSliders);
pitchRange.addEventListener("input", updateSliders);

resetSlidersBtn.addEventListener("click", () => {
    speedRange.value = "0";
    pitchRange.value = "0";
    updateSliders();
});


// =====================================
// SPA NAVIGATION
// =====================================

const navButtons = document.querySelectorAll(".nav-btn");
const studioPage = document.getElementById("studioPage");
const historyPage = document.getElementById("historyPage");

navButtons.forEach(button => {
    button.addEventListener("click", () => {
        const selectedPage = button.dataset.page;

        navButtons.forEach(btn => btn.classList.remove("active"));
        button.classList.add("active");

        studioPage.classList.toggle("active", selectedPage === "studio");
        historyPage.classList.toggle("active", selectedPage === "history");

        if (selectedPage === "history") {
            loadHistory();
        }
    });
});


// =====================================
// UPDATE SELECTED VOICE
// =====================================

function updateVoice() {
    if (!selectedVoiceLabel) {
        return;
    }
    const language = languageSelect.value;
    const gender = genderSelect.value;
    const selected = voices[language][gender];

    selectedVoiceLabel.textContent = selected.label;
}

languageSelect.addEventListener("change", updateVoice);
genderSelect.addEventListener("change", updateVoice);


// =====================================
// WORD AND CHARACTER COUNTER
// =====================================

function updateCounter() {
    const text = textInput.value.trim();
    const words = text ? text.split(/\s+/).length : 0;

    document.getElementById("wordCount").textContent =
        words + (words === 1 ? " word" : " words");

    document.getElementById("charCount").textContent =
        `${textInput.value.length} / 5000`;
}

textInput.addEventListener("input", updateCounter);


// =====================================
// STATUS MESSAGE
// =====================================

function showStatus(message, type = "success") {
    statusMessage.textContent = message;
    if (type === "error") {
        statusMessage.className = "status-message error";
    } else if (type === "info") {
        statusMessage.className = "status-message info";
    } else {
        statusMessage.className = "status-message";
    }
}


// =====================================
// SHARED AUDIO PLAYER HELPER
// =====================================

function showAudioPlayer(audioUrl, title, downloadName, autoplay = false) {
    if (audioResultTitle) {
        audioResultTitle.textContent = title;
    }
    audioPlayer.src = audioUrl;

    downloadBtn.href = audioUrl;
    downloadBtn.download = downloadName;

    audioResult.hidden = false;
    audioPlayer.load();
    audioResult.scrollIntoView({ behavior: "smooth", block: "nearest" });

    if (autoplay) {
        audioPlayer.play().catch(() => {
            // Browser may block autoplay; user can click play manually
        });
    }
}


// =====================================
// GENERATE SPEECH
// =====================================

generateBtn.addEventListener("click", async () => {
    const text = textInput.value.trim();

    if (!text) {
        showStatus("Please enter some text first.", "error");
        return;
    }

    const language = languageSelect.value;
    const gender = genderSelect.value;
    const voice = voices[language][gender].name;
    const speed = formatSpeed(speedRange.value);
    const pitch = formatPitch(pitchRange.value);

    generateBtn.disabled = true;
    generateBtn.textContent = "Generating speech...";
    showStatus("Please wait. Generating your speech...", "info");
    audioResult.hidden = true;

    try {
        const response = await fetch("/api/generate", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                text,
                voice,
                speed,
                pitch
            })
        });

        const data = await response.json();

        if (!response.ok || data.success === false) {
            throw new Error(data.message || data.error || "Speech generation failed.");
        }

        showAudioPlayer(
            data.audio_url,
            "generated_speech.mp3",
            false
        );
        loadHistory();
    } catch (error) {
        showStatus(error.message, "error");
    } finally {
        generateBtn.disabled = false;
        generateBtn.textContent = "Generate Speech";
    }
});


// =====================================
// RENDER & LOAD HISTORY
// =====================================

function buildHistoryPreview(rawText, maxChars = 56) {
    const collapsed = String(rawText || "").replace(/\s+/g, " ").trim();
    if (!collapsed) {
        return { preview: "(Empty text)", truncated: false, words: 0 };
    }

    const words = collapsed.split(" ").length;

    const phraseMatch = collapsed.match(/^(.+?)(?:[.!?።፧;\n]+(?:\s+|$)|$)/);
    let preview = (phraseMatch ? phraseMatch[1] : collapsed).trim();
    const remainder = phraseMatch ? collapsed.slice(phraseMatch[0].length).trim() : "";
    let truncated = remainder.length > 0;

    if (preview.length > maxChars) {
        const sliced = preview.slice(0, maxChars);
        const lastSpace = sliced.lastIndexOf(" ");
        preview = (lastSpace > 20 ? sliced.slice(0, lastSpace) : sliced).trim();
        truncated = true;
    }

    if (truncated) {
        preview = `${preview}…`;
    }

    return { preview, truncated, words };
}

function renderHistory() {
    const query = historySearch.value.trim().toLowerCase();
    const languageFilter = historyLanguageFilter.value;

    const filtered = allHistoryItems.filter(item => {
        const itemLanguage = item.language || (
            item.voice_name.startsWith("am-") ? "Amharic" : "English"
        );
        const matchesLanguage = languageFilter === "all" || itemLanguage === languageFilter;
        const textMatches = String(item.input_text || "").toLowerCase().includes(query);
        const voiceMatches = String(item.voice_name || "").toLowerCase().includes(query);
        return matchesLanguage && (!query || textMatches || voiceMatches);
    });

    historyList.innerHTML = "";

    if (allHistoryItems.length === 0) {
        historyList.innerHTML =
            '<p class="empty-history">No speech history yet.</p>';
        return;
    }

    if (filtered.length === 0) {
        historyList.innerHTML =
            '<p class="empty-history">No matching speech history found.</p>';
        return;
    }

    filtered.forEach(item => {
        const wrapper = document.createElement("div");
        wrapper.className = "history-entry";

        const div = document.createElement("div");
        div.className = "history-item";

        const audioUrl = item.audio_url ||
            "/" + String(item.audio_path || "").replace(/\\/g, "/");

        const { preview, truncated, words } = buildHistoryPreview(item.input_text);
        const collapsedFullText = String(item.input_text || "").replace(/\s+/g, " ").trim();
        const hasMoreContent = truncated;

        // Icon
        const icon = document.createElement("div");
        icon.className = "history-icon";
        icon.textContent = "♫";

        // Details
        const details = document.createElement("div");
        details.className = "history-details";

        const title = document.createElement("strong");
        title.textContent = preview;
        title.title = collapsedFullText;

        const info = document.createElement("small");
        const languageName = item.language || (
            item.voice_name.startsWith("am-") ? "Amharic" : "English"
        );
        const genderName = item.voice_name.includes("Mekdes") ||
            item.voice_name.includes("Jenny")
            ? "Female"
            : "Male";

        const extras = [`${words} ${words === 1 ? "word" : "words"}`];
        if (item.speech_speed && item.speech_speed !== "+0%") {
            extras.push(`Speed ${item.speech_speed}`);
        }
        if (item.pitch && item.pitch !== "+0Hz") {
            extras.push(`Pitch ${item.pitch}`);
        }

        const meta = [languageName, genderName, ...extras, item.created_at]
            .filter(Boolean)
            .join(" • ");
        info.textContent = meta;

        details.appendChild(title);
        details.appendChild(info);

        let fullTextEl = null;
        if (hasMoreContent) {
            const toggleBtn = document.createElement("button");
            toggleBtn.type = "button";
            toggleBtn.className = "history-toggle-text";
            toggleBtn.textContent = "Show full text";

            fullTextEl = document.createElement("p");
            fullTextEl.className = "history-full-text";
            fullTextEl.textContent = item.input_text;
            fullTextEl.hidden = true;

            toggleBtn.addEventListener("click", () => {
                const isHidden = fullTextEl.hidden;
                fullTextEl.hidden = !isHidden;
                toggleBtn.textContent = isHidden ? "Hide text" : "Show full text";
            });

            details.appendChild(toggleBtn);
        }

        // Play button
        const playButton = document.createElement("button");
        playButton.className = "history-play";
        playButton.textContent = "▶";
        playButton.title = "Play speech";

        playButton.addEventListener("click", () => {
            showAudioPlayer(
                audioUrl,
                `Playing: ${preview}`,
                "previous_speech.mp3",
                true
            );
        });

        // Delete button
        const deleteButton = document.createElement("button");
        deleteButton.className = "delete-history";
        deleteButton.textContent = "×";
        deleteButton.title = "Delete history";

        deleteButton.addEventListener("click", () => {
            deleteHistory(item.id);
        });

        div.appendChild(icon);
        div.appendChild(details);
        div.appendChild(playButton);
        div.appendChild(deleteButton);

        wrapper.appendChild(div);
        if (fullTextEl) {
            wrapper.appendChild(fullTextEl);
        }

        historyList.appendChild(wrapper);
    });
}

async function loadHistory() {
    try {
        const response = await fetch("/api/history");
        const data = await response.json();

        if (!response.ok || data.success === false) {
            throw new Error(data.message || data.error || "Unable to load history.");
        }

        allHistoryItems = Array.isArray(data) ? data : (data.history || []);
        renderHistory();
    } catch (error) {
        const wrapper = document.createElement("div");
        wrapper.className = "history-error-state";
        wrapper.setAttribute("role", "alert");

        const message = document.createElement("p");
        message.className = "empty-history";
        message.textContent = error.message || "Unable to load history.";

        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "retry-btn";
        retryBtn.textContent = "Retry";
        retryBtn.addEventListener("click", async () => {
            retryBtn.disabled = true;
            retryBtn.textContent = "Retrying...";
            await loadHistory();
        });

        wrapper.appendChild(message);
        wrapper.appendChild(retryBtn);

        historyList.innerHTML = "";
        historyList.appendChild(wrapper);
    }
}

historySearch.addEventListener("input", renderHistory);
historyLanguageFilter.addEventListener("change", renderHistory);


// =====================================
// DELETE HISTORY
// =====================================

async function deleteHistory(id) {
    if (!confirm("Delete this speech from history?")) {
        return;
    }

    // Remove immediately from local state and visible list
    allHistoryItems = allHistoryItems.filter(item => item.id !== id);
    renderHistory();

    try {
        const response = await fetch(`/api/history/${id}`, {
            method: "DELETE"
        });

        const data = await response.json();

        if (!response.ok || data.success === false) {
            throw new Error(data.message || data.error || "Unable to delete history.");
        }
    } catch (error) {
        // Restore the actual database state if deletion failed
        await loadHistory();
        alert(error.message);
    }
}


// =====================================
// INITIALIZE
// =====================================

updateSliders();
updateVoice();
updateCounter();
loadHistory();
