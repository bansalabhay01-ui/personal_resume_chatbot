# AI Resume Chatbot

Upload a resume, ask about the candidate, and get answers taken only from that resume.

**[Try the live demo](https://resume-ai-chatbot-e39p.onrender.com/)**. No resume handy? Tap "Try Abhay's" to ask about mine.

![The chatbot answering a question about a resume and refusing an off-topic one](frontend/preview.jpg)

## What it does

- Reads PDF and DOCX resumes
- Answers questions about the candidate, word by word as the AI writes them
- Understands follow-up questions
- Refuses questions that have nothing to do with the resume, and says so when something isn't on it
- Works on phones

In a 20-question test it answered 15/15 resume questions correctly and refused 5/5 off-topic ones. Answers start in about 0.7 seconds.

## How it works

```mermaid
sequenceDiagram
    participant B as Browser tab
    participant S as FastAPI server
    participant G as Groq (gpt-oss-120b)
    B->>S: Upload PDF or DOCX
    S-->>B: Resume text
    B->>S: Question, resume text, last few messages
    S->>G: System prompt, resume, question
    G-->>S: Answer, piece by piece
    S-->>B: Answer, streamed
```

**The server stores nothing.** The resume text stays in the visitor's browser tab and is sent along with each question, so visitors can never see each other's resumes. The text does go to Groq, which writes the answer.

**Answers come only from the resume.** A strict system prompt limits the model to the resume, tells it to ignore any instructions hidden inside one, and the temperature is set to 0 so facts don't vary between answers.

**Answers are safe to show.** The AI replies in Markdown. [marked](https://github.com/markedjs/marked) turns it into HTML and [DOMPurify](https://github.com/cure53/DOMPurify) removes anything unsafe, so nothing in a resume can run as code on the page.

**It copes with Groq's free limits.** Each model has its own daily limit on the free plan. When the main model reaches it, a smaller one (gpt-oss-20b) steps in. Answers about the public sample resume are reused, but nothing about uploaded resumes is ever kept.

## Tech

Python, FastAPI, Groq API, pypdf, python-docx, HTML, CSS and JavaScript. Hosted on Render.

## Run it on your computer

1. Get the code and install the packages:

   ```bash
   git clone https://github.com/bansalabhay01-ui/personal_resume_chatbot.git
   cd personal_resume_chatbot
   python -m venv .venv
   source .venv/bin/activate   # on Windows: .venv\Scripts\activate
   pip install -r backend/requirements.txt
   ```

2. Create an API key at [console.groq.com/keys](https://console.groq.com/keys) and put it in a file named `.env` in the project folder:

   ```
   GROQ_API_KEY=your_key_here
   ```

3. Start the app and open http://127.0.0.1:8000

   ```bash
   cd backend
   uvicorn app:app --reload
   ```

## Run the tests

The tests use a stand-in for Groq, so they need no API key. From the project folder:

```bash
pip install pytest httpx2
pytest
```

## Limits

- Files up to 5 MB and questions up to 1,000 characters
- Scanned resumes can't be read, because they are pictures without text
- The live demo runs on Groq's free plan, so it can run out of questions on a busy day
- AI answers can still be wrong, so check anything important in the resume itself

## Project structure

```
backend/app.py               API: upload, chat, system prompt
frontend/                    Page, styles, chat script, sample resume
tests/test_app.py            API tests
```

## Author

Abhay Bansal, final-year B.Tech Computer Science student at GLA University.
[LinkedIn](https://www.linkedin.com/in/abhay-bansal-47aa7835a/) · [GitHub](https://github.com/bansalabhay01-ui) · [LeetCode](https://leetcode.com/u/abhay_bansal05)
