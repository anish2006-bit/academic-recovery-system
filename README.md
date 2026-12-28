# Academic Recovery
On Windows with Python 3.12 run start.cmd, then open http://127.0.0.1:8000/docs.
For manual setup install backend/requirements.txt into a virtual environment, run
python -m unittest discover -v and python -m uvicorn backend.main:app.
To restore history in a fresh extracted folder without .git, run
git clone history.bundle ../recovery-dev and work in that clone.

Only use trusted PDFs locally. No OCR, authentication, persistence or external models yet.
The PDF endpoint returns text by page. Topics are entered manually.
Plan one remaining study window at a time, excluding breaks. Re-submit the remaining
minutes and updated topic estimates to recalculate. No automatic tracking yet.
A prerequisite clears at 80% input mastery or after its planned duration rounded up
to 15 minutes. Scheduled time is not proof of learning. Deferred includes partly covered topics.
Greedy priority uses weight times remaining mastery gap times marginal exponential gain.
It can miss valuable prerequisite chains. No optimality or exam performance guarantee.
