# Algorithms

## Study planning model

A topic is assigned a weight, initial mastery, planned duration, prerequisites,
and optional advanced scheduling fields. A study block is 15 minutes.
Prerequisites are considered complete when mastery is at least 0.8 or when the
allocated study duration reaches the topic's planned duration.

The advanced model additionally supports availability, deadlines, breaks,
revision reserves, learning rates, disruption penalties, and previous
allocations. These constraints are not implemented uniformly in the original
`/api/plan` planner.

## Utility

For topic $t$, allocated minutes $m$, completed or planned minutes $d$, weight
$w_t$, initial mastery $k_t$, and learning rate $r_t$, the gain is:

$$
G_t(m,d)=w_t(1-k_t)e^{-r_t d}(1-e^{-r_t m})
$$

The exponential term represents decreasing marginal gain for additional study
time. In the original planner, `minutes` acts as the duration scale and the
gain curve uses a rate of $1 / minutes$.

Total utility is the sum of topic gains:

$$
U=\sum_t G_t(m_t,d_t)
$$

This is a simulation or optimization objective. It is not a measured prediction
of exam performance or learning outcomes.

## Baseline greedy planner

`POST /api/plan` uses `backend/planner.py`. It:

1. creates 15-minute blocks;
2. excludes topics whose prerequisites are incomplete;
3. adds the gain for the next block;
4. chooses the highest estimated gain;
5. repeats until the block budget is exhausted;
6. marks topics as deferred if they remain incomplete.

For planned duration $M_t$ and already allocated duration $s_t$, the score for
the next 15-minute block is:

$$
w_t(1-k_t)e^{-s_t/M_t}(1-e^{-15/M_t})
$$

This is the marginal change in the baseline gain curve, where the duration
parameter $M_t$ also determines the decay scale. A topic is cleared after its
scheduled duration or when input mastery is at least 0.8.

Status: completed for the public baseline. It does not honor breaks, deadlines,
availability flags, revision reserves, or previous allocation penalties. The
implementation also may miss valuable prerequisite chains.

## Advanced allocation methods

`POST /api/courses/{course}/optimize` uses `backend/optimization.py`.
It represents all advanced methods as 15-minute allocations and returns utility,
unused time, deferred reasons, and disruption.

```mermaid
flowchart TD
    W[Window with topics and constraints] --> C[Remove mastered topics]
    C --> O[Topologically order eligible topics]
    O --> M{Method}
    M --> E[Equal allocation]
    M --> P[Priority allocation]
    M --> G[Marginal allocation]
    M --> D[DP allocation]
    E --> R[Render timed slots]
    P --> R
    G --> R
    D --> R
    R --> V[Verify prerequisites and limits]
```

### Equal

Repeatedly adds blocks to the eligible topic with the least allocated duration.
It avoids concentration but does not directly optimize topic utility.

### Priority

Scores a topic by:

$$
P_t=w_t(1-k_t)
$$

It repeats the highest-priority eligible topic while it remains feasible.

### Marginal

Scores the marginal gain of the next block:

$$
\Delta U_t(m)=G_t(m+d_t)-G_t(d_t)
$$

It is the default advanced heuristic. It subtracts the disruption penalty
for a changed allocation when recovery mode provides a previous schedule.

### Dynamic programming

The DP method enumerates 15-minute allocations and tracks time and prerequisite
completion. It retains at most 512 states per stage, keyed by end time and the
subset of prerequisites relevant to future topics. Pruning improves runtime but
can remove a globally better solution.

Status: implemented and verified for constraint behavior in synthetic tests.
No optimality guarantee is made for the heuristic or DP mode.

## Exact and CP-SAT solver

`backend/solver.py` provides equal, priority, marginal, exact, and CP-SAT methods
for the `/api/ai/solve` endpoint. It also supports continuous-study windows,
revision blocks, breaks, previous allocations, and disruption penalties.

The exact method enumerates states and is limited to seven topics and 180
minutes. The CP-SAT model is bounded by 60 topics, but `ortools` must be
installed.

The solver objective combines utility and disruption:

$$
J=U-\lambda D
$$

where $D$ is the absolute block-count difference from the previous allocation
and $\lambda$ is the disruption penalty.

The CP-SAT constraint formulation limits each topic to one start slot and
requires planned prerequisite blocks to complete before a dependent topic starts.

Status: exact and CP-SAT are implemented. CP-SAT reports optimal or feasible
status and a relative bound gap where available. It is not a guarantee of real
exam improvement.

## Mastery

### Bayesian Knowledge Tracing

An attempt updates mastery with an observation-dependent posterior:

$$
P(L\mid O)=
\frac{P(O\mid L)P(L)}{P(O\mid L)P(L)+P(O\mid \neg L)(1-P(L))}
$$

The posterior is then adjusted by a configured learning rate:

$$
k'=P(L\mid O)+(1-P(L\mid O))\alpha
$$

where $\alpha$ is the configured learning parameter. Defaults include an initial
mastery of 0.2, guess probability 0.2, slip probability 0.1, and learning
probability 0.1.

Status: completed for local state updates. The implementation stores snapshots
and can report a mastery profile, but BKT parameters have not been calibrated
against observed outcomes.

### Beta estimate

The system also reports a Beta mean and standard deviation from correct and
incorrect counts:

$$
\mu=\frac{\alpha+c}{\alpha+\beta+i+c}
$$

$$
\sigma=\sqrt{\frac{\mu(1-\mu)}{\alpha+\beta+c+i+1}}
$$

Here $c$ is correct count and $i$ is incorrect count. Status: implemented as a
separate descriptive estimate.

## Prerequisite graph

The graph service uses NetworkX to:

- detect missing prerequisite names;
- detect cycles;
- generate topological order;
- calculate prerequisite closure;
- identify a path needed for selected targets;
- combine stored edge explanations.

### Concept discovery and prerequisite proposals

The authenticated course-analysis route extracts candidate concepts from
quality-filtered pages, syllabus headings and transcript cues. It filters
common OCR noise and merges case-inconsistent labels. Prerequisite proposals
come from adjacent recognized section headings or explicit language such as
"requires", "depends on" and "builds on". Section-order proposals have lower
confidence than explicit cues. Each proposed edge is checked by `graph.analyze`
and rejected if it would make a cycle. Proposals require review before being
accepted; discovery is heuristic and can miss or misname concepts.

The graph service then provides validation and navigation: cycle detection,
topological ordering, missing-name reporting, prerequisite closure, and paths
to selected targets. Edges are stored as topic-name requirements, with optional
edge explanations in a separate table.

## PYQ analytics and assignment matching

PYQ processing uses question-number patterns and OCR mark normalization, then
infers a year from the document name or examination header. It reports parsed
questions, mark coverage, topic similarity, frequency, known marks and a
recency-weighted count. Where a single question group is unmarked and the
remaining groups are complete, the remaining full-mark total may be assigned
with an explicit inference warning. Unmatched or inconsistent papers retain a
structured mismatch warning rather than silently claiming complete coverage.

Assignment-to-exam connections compare extracted question text against prior
questions and usable notes/transcript passages. Links require lexical overlap
including at least one non-generic term; optional embeddings contribute to the
score when configured. Source comparison searches requested categories and
returns `insufficient` when the required source categories cannot be supported.
These are review aids, not proof of shared learning objectives or predictions
of exam appearance.

## Retrieval and grounded tutoring

BM25-style document search ranks quality-filtered passages using term frequency,
inverse document frequency, and document-length normalization. Dense retrieval
uses normalized local embeddings and dot-product similarity. Hybrid retrieval
combines ranked results with reciprocal-rank fusion:

$$
S(d)=\sum_r \frac{1}{60+p_r(d)}
$$

Optional local cross-encoder reranking runs after retrieval. When course codes
are detected, the tutoring retriever filters conflicting-course documents and
fails closed on an ambiguous course-code tie.

Tutoring context is limited to matching, usable evidence and filtered for
prompt-injection-like text. Generated items must cite unique evidence IDs and
include exact supporting quotes. Invalid citations or unsupported responses are
rejected; no evidence produces an `insufficient` response. Without a local
generation provider, the system returns extractive evidence. Ollama can provide
local structured generation; Gemini is unavailable for private course prompts.

Status: BM25 is available without model files. Dense search, hybrid search and
reranking require optional local models or environment configuration. The
retrieval benchmark is small and synthetic; it does not demonstrate course
coverage or answer correctness.

## OCR

Native PDF text is preferred. On Windows, pages with no readable text can be
sent to a local OCR process. OCR text remains text, not verified LaTeX.

Status: Windows OCR is implemented and has synthetic tests. Printed sentences
and exam text can be recognized, but mathematical samples have shown symbol and
layout loss. Formula-to-LaTeX recognition is planned and not evaluated.
