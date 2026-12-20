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

function updateSliders() {
    speedValue.textContent = formatSpeed(speedRange.value);
    pitchValue.textContent = formatPitch(pitchRange.value);
}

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
    audioResultTitle.textContent = title;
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
            "Your Generated Speech",
            "generated_speech.mp3",
            false
        );

        showStatus(data.message || "Speech generated successfully!", "success");
        loadHistory();
    } catch (error) {
        showStatus(error.message, "error");
    } finally {
        generateBtn.disabled = false;
        generateBtn.innerHTML = "✦ Generate Speech";
    }
});


// =====================================
// RENDER & LOAD HISTORY
// =====================================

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
        const div = document.createElement("div");
        div.className = "history-item";

        const audioUrl = item.audio_url ||
            "/" + String(item.audio_path || "").replace(/\\/g, "/");

        // Icon
        const icon = document.createElement("div");
        icon.className = "history-icon";
        icon.textContent = "♫";

        // Details
        const details = document.createElement("div");
        details.className = "history-details";

        const title = document.createElement("strong");
        title.textContent = item.input_text;

        const info = document.createElement("small");
        const languageName = item.language || (
            item.voice_name.startsWith("am-") ? "Amharic" : "English"
        );
        const genderName = item.voice_name.includes("Mekdes") ||
            item.voice_name.includes("Jenny")
            ? "Female"
            : "Male";

        const extras = [];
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

        // Play button
        const playButton = document.createElement("button");
        playButton.className = "history-play";
        playButton.textContent = "▶";
        playButton.title = "Play speech";

        playButton.addEventListener("click", () => {
            const snippet = item.input_text.length > 42
                ? `${item.input_text.slice(0, 42)}…`
                : item.input_text;
            showAudioPlayer(
                audioUrl,
                `Playing: ${snippet}`,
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

        historyList.appendChild(div);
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
        const empty = document.createElement("p");
        empty.className = "empty-history";
        empty.textContent = error.message || "Unable to load history.";
        historyList.innerHTML = "";
        historyList.appendChild(empty);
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
// REFRESH HISTORY
// =====================================

document.getElementById("refreshHistory")
    .addEventListener("click", loadHistory);


// =====================================
// INITIALIZE
// =====================================

updateSliders();
updateVoice();
updateCounter();
loadHistory();
