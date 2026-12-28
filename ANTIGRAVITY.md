Build and test the complete first frontend for Academic Recovery on Windows.
Read README.md, AGENTS.md and openapi.json. If history.bundle exists and no .git directory exists,
clone it into a new unused sibling folder with Git and work inside that clone. Never overwrite existing work.
Own frontend/ only. Use React, TypeScript, Vite, npm.cmd and a Vite /api proxy to http://127.0.0.1:8000.
Run start.cmd from the project root if the API is offline. Use no paid tools, no external AI calls and no cloud uploads.
Design a responsive, accessible study workspace with clear typography, a warm white background,
deep navy text and teal accents. Prioritise the next study block and remaining time.
Implement a labelled Classical Mechanics demo with editable weights, mastery percentages converted
to fractions, duration, prerequisites and available minutes. Support adding/removing topics.
POST /api/plan and display ordered sessions, explanations, unfinished topics and spare minutes.
Add a missed-time control that reduces remaining time and lets the student update estimates before replanning.
Keep the old plan for comparison. Explain this is a heuristic. Never invent marks or mastery.
POST raw PDF bytes to /api/pages with application/pdf. Show numbered searchable page text,
empty-page OCR warnings and manual topic entry. Do not persist document contents.
Show actionable validation and offline errors. Never fake successful requests.
Run type checking, tests, production build and browser smoke tests on desktop and mobile,
including a cyclic prerequisite, a shorter plan and a generated two-page text PDF.
Fix failures, commit working increments locally and return the working folder, URL, test results,
commit hashes and blockers. Do not publish or push.
