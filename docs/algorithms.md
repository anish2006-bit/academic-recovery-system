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

The greedy score is:

$$
w_t(1-k_t)e^{-d_t/r_t}(1-e^{-15/r_t})
$$

In the current implementation, `$r_t$` is $1 / minutes$. A topic is cleared after
its scheduled duration or when input mastery is at least 0.8.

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

Status: completed for graph validation and navigation. The graph remains
partially dependent on manual topic entry and dependency definitions.

## Retrieval

BM25-style document search ranks chunks using term frequency, inverse document
frequency, and document length normalization.

Dense retrieval encodes the query and each chunk and uses cosine-like dot
products after normalized local embeddings. Hybrid retrieval applies reciprocal
rank fusion:

$$
S(d)=\sum_r \frac{1}{60+p_r(d)}
$$

Status: BM25 is completed. Dense and hybrid retrieval require optional local
model files or environment configuration. Reranking is optional.

## OCR

Native PDF text is preferred. On Windows, pages with no readable text can be
sent to a local OCR process. OCR text remains text, not verified LaTeX.

Status: Windows OCR is implemented and has synthetic tests. Printed sentences
and exam text can be recognized, but mathematical samples have shown symbol and
layout loss. Formula-to-LaTeX recognition is planned and not evaluated.
