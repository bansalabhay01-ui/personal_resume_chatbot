const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("file-input");
const uploadStatus = document.getElementById("upload-status");
const uploadedFilename = document.getElementById("uploaded-filename");
const clearBtn = document.getElementById("clear-btn");
const chatMessages = document.getElementById("chat-messages");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const sendBtn = document.getElementById("send-btn");

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB, same limit as the server

let resumeText = ""; // kept only in this browser tab and sent with each question
let isStreaming = false;

// ===== Upload Logic =====

dropZone.addEventListener("click", () => fileInput.click());

dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
});

dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("drag-over");
});

dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
});

fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (file) uploadFile(file);
});

clearBtn.addEventListener("click", () => {
    resumeText = "";
    uploadStatus.classList.add("hidden");
    dropZone.classList.remove("hidden");
    chatInput.disabled = true;
    sendBtn.disabled = true;
    addBotMessage("Resume removed. Please upload a new one to continue.");
});

async function uploadFile(file) {
    fileInput.value = ""; // lets the same file be picked again after an error

    const ext = file.name.split(".").pop().toLowerCase();
    if (!["pdf", "docx"].includes(ext)) {
        addBotMessage("⚠️ Only PDF and DOCX files are supported. Please try again.");
        return;
    }
    if (file.size > MAX_FILE_BYTES) {
        addBotMessage("⚠️ This file is too large. The limit is 5 MB.");
        return;
    }

    dropZone.classList.add("hidden");
    addBotMessage("📤 Uploading resume...");

    const formData = new FormData();
    formData.append("file", file);

    try {
        const res = await fetch("/upload", { method: "POST", body: formData });
        const data = await res.json();

        if (!res.ok) {
            addBotMessage("❌ " + (data.error || "Upload failed. Please try again."));
            dropZone.classList.remove("hidden");
            return;
        }

        resumeText = data.resume_text;
        uploadedFilename.textContent = data.filename;
        uploadStatus.classList.remove("hidden");
        chatInput.disabled = false;
        sendBtn.disabled = false;
        chatInput.focus();

        addBotMessage("✅ Resume uploaded! Ask me anything about the candidate — skills, experience, education, projects, etc.");
    } catch (err) {
        addBotMessage("❌ Could not reach the server. Please try again in a minute.");
        dropZone.classList.remove("hidden");
    }
}

// ===== Chat Logic =====

chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const msg = chatInput.value.trim();
    if (!msg || isStreaming || !resumeText) return;
    sendMessage(msg);
});

async function sendMessage(message) {
    addUserMessage(message);
    chatInput.value = "";
    isStreaming = true;
    chatInput.disabled = true;
    sendBtn.disabled = true;

    // Create bot message container with typing indicator
    const messageDiv = document.createElement("div");
    messageDiv.className = "message bot-message";
    messageDiv.innerHTML = `
        <div class="message-avatar">🤖</div>
        <div class="message-bubble">
            <div class="typing-indicator">
                <span></span><span></span><span></span>
            </div>
        </div>
    `;
    chatMessages.appendChild(messageDiv);
    scrollToBottom();

    const bubble = messageDiv.querySelector(".message-bubble");

    try {
        const res = await fetch("/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message, resume_text: resumeText })
        });

        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            bubble.innerHTML = `<p>❌ ${escapeHtml(data.error || "Something went wrong. Please try again.")}</p>`;
            finishStreaming();
            return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let fullText = "";
        let errorText = "";
        bubble.innerHTML = "<p></p>";
        const textEl = bubble.querySelector("p");

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            // A chunk can end in the middle of a line, so keep the unfinished part for the next one
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop();

            for (const line of lines) {
                if (!line.startsWith("data: ")) continue;
                const payload = line.slice(6).trim();
                if (payload === "[DONE]") break;

                try {
                    const parsed = JSON.parse(payload);
                    if (parsed.token) {
                        fullText += parsed.token;
                        textEl.innerHTML = formatText(fullText);
                        scrollToBottom();
                    }
                    if (parsed.error) errorText = parsed.error;
                } catch (_) {}
            }
        }

        if (errorText) {
            const partial = fullText ? formatText(fullText) + "<br>" : "";
            textEl.innerHTML = `${partial}⚠️ ${escapeHtml(errorText)}`;
            scrollToBottom();
        } else if (!fullText.trim()) {
            bubble.innerHTML = "<p>🤔 No response received. Try asking again.</p>";
        }
    } catch (err) {
        bubble.innerHTML = "<p>❌ Could not reach the server. Please try again in a minute.</p>";
    }

    finishStreaming();
}

function finishStreaming() {
    isStreaming = false;
    // Stay locked if the resume was removed while the answer was arriving
    chatInput.disabled = !resumeText;
    sendBtn.disabled = !resumeText;
    chatInput.focus();
}

// ===== Message Helpers =====

function addUserMessage(text) {
    const div = document.createElement("div");
    div.className = "message user-message";
    div.innerHTML = `
        <div class="message-avatar">👤</div>
        <div class="message-bubble"><p>${escapeHtml(text)}</p></div>
    `;
    chatMessages.appendChild(div);
    scrollToBottom();
}

function addBotMessage(text) {
    const div = document.createElement("div");
    div.className = "message bot-message";
    div.innerHTML = `
        <div class="message-avatar">🤖</div>
        <div class="message-bubble"><p>${escapeHtml(text)}</p></div>
    `;
    chatMessages.appendChild(div);
    scrollToBottom();
}

function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
}

function formatText(text) {
    // Escape first, so nothing in a resume or an answer can run as code on this page
    const lines = escapeHtml(text)
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .split("\n");

    let html = "";
    let inList = false;

    for (const line of lines) {
        const bullet = line.match(/^\s*[-*•]\s+(.+)$/);
        if (bullet) {
            if (!inList) html += "<ul>";
            inList = true;
            html += `<li>${bullet[1]}</li>`;
        } else if (inList && !line.trim()) {
            continue; // blank line between bullets
        } else {
            if (inList) html += "</ul>";
            inList = false;
            html += line + "<br>";
        }
    }
    if (inList) html += "</ul>";

    return html.replace(/(<br>)+$/, "");
}
