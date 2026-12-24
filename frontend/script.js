const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("file-input");
const uploadArea = document.getElementById("upload-area");
const sampleBtn = document.getElementById("sample-btn");
const uploadStatus = document.getElementById("upload-status");
const uploadedFilename = document.getElementById("uploaded-filename");
const clearBtn = document.getElementById("clear-btn");
const chatPanel = document.getElementById("chat-panel");
const chatMessages = document.getElementById("chat-messages");
const suggestions = document.getElementById("suggestions");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const sendBtn = document.getElementById("send-btn");

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB, same limit as the server

// The server stores nothing, so the resume and the chat live only in this browser tab
let resumeText = "";
let chatHistory = []; // earlier questions and answers, sent along so follow-up questions make sense
let isStreaming = false;

// ===== Upload Logic =====

dropZone.addEventListener("click", (e) => {
    // The Browse button already opens the file picker by itself
    if (e.target === fileInput || e.target.closest("label")) return;
    fileInput.click();
});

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
    chatHistory = [];
    uploadStatus.classList.add("hidden");
    suggestions.classList.add("hidden");
    uploadArea.classList.remove("hidden");
    chatInput.disabled = true;
    sendBtn.disabled = true;
    addBotMessage("Resume removed. Please upload a new one to continue.");
});

sampleBtn.addEventListener("click", async () => {
    try {
        const res = await fetch("/static/sample_resume.txt");
        if (!res.ok) throw new Error("not found");
        resumeReady(await res.text(), "Abhay Bansal's resume");
    } catch (err) {
        addBotMessage("❌ Could not load the sample resume. Please try again.");
    }
});

function resumeReady(text, name) {
    resumeText = text;
    chatHistory = [];
    uploadedFilename.textContent = name;
    uploadArea.classList.add("hidden");
    uploadStatus.classList.remove("hidden");
    suggestions.classList.remove("hidden");
    chatInput.disabled = false;
    sendBtn.disabled = false;
    addBotMessage("✅ Resume ready! Ask me anything about the candidate, or pick a question below.");
    chatPanel.scrollIntoView({ block: "nearest" });
    focusInput();
}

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

    uploadArea.classList.add("hidden");
    addBotMessage("📤 Uploading resume...");

    const formData = new FormData();
    formData.append("file", file);

    try {
        const res = await fetch("/upload", { method: "POST", body: formData });
        const data = await res.json();

        if (!res.ok) {
            addBotMessage("❌ " + (data.error || "Upload failed. Please try again."));
            uploadArea.classList.remove("hidden");
            return;
        }

        resumeReady(data.resume_text, data.filename);
    } catch (err) {
        addBotMessage("❌ Could not reach the server. Please try again in a minute.");
        uploadArea.classList.remove("hidden");
    }
}

// ===== Chat Logic =====

chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const msg = chatInput.value.trim();
    if (!msg || isStreaming || !resumeText) return;
    sendMessage(msg);
});

suggestions.addEventListener("click", (e) => {
    if (e.target.tagName === "BUTTON" && resumeText && !isStreaming) sendMessage(e.target.textContent);
});

async function sendMessage(message) {
    const resume = resumeText; // to notice if the resume is swapped while the answer arrives
    suggestions.classList.add("hidden");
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
            body: JSON.stringify({ message, resume_text: resume, history: chatHistory.slice(-6) })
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
        bubble.innerHTML = '<div class="answer"></div>';
        const textEl = bubble.querySelector(".answer");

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
                        textEl.innerHTML = formatAnswer(fullText);
                        scrollToBottom();
                    }
                    if (parsed.error) errorText = parsed.error;
                } catch (_) {}
            }
        }

        if (errorText) {
            textEl.innerHTML = `${formatAnswer(fullText)}<p>⚠️ ${escapeHtml(errorText)}</p>`;
            scrollToBottom();
        } else if (!fullText.trim()) {
            bubble.innerHTML = "<p>🤔 No response received. Try asking again.</p>";
        } else if (resume === resumeText) {
            chatHistory.push({ role: "user", content: message }, { role: "assistant", content: fullText });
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
    focusInput();
}

function focusInput() {
    // On phones this would open the keyboard over the answer, so only do it for mouse users
    if (window.matchMedia("(pointer: fine)").matches) chatInput.focus({ preventScroll: true });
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

// Answers arrive as Markdown. marked turns them into HTML, and DOMPurify keeps only the tags listed
// here, so nothing in a resume or an answer can run as code or load anything from another site.
const ALLOWED_TAGS = ["p", "br", "strong", "em", "ul", "ol", "li", "a", "code", "pre", "blockquote",
    "h1", "h2", "h3", "h4", "table", "thead", "tbody", "tr", "th", "td"];

if (window.DOMPurify) {
    DOMPurify.addHook("afterSanitizeAttributes", (el) => {
        if (el.tagName === "A") {
            el.target = "_blank";
            el.rel = "noopener noreferrer";
        }
    });
}

function formatAnswer(text) {
    if (!window.marked || !window.DOMPurify) return escapeHtml(text).replace(/\n/g, "<br>");
    return DOMPurify.sanitize(marked.parse(text, { breaks: true }), { ALLOWED_TAGS, ALLOWED_ATTR: ["href"] });
}
