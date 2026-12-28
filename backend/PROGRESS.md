# Advanced backend checkpoint

A. Windows x64, 16 logical processors, 16.85 GB RAM, Intel Iris Xe, 16.89 GB disk free at inspection. Existing .venv uses Anaconda Python 3.13.5 despite the system launcher selecting 3.15. Use .venv/advanced for optional packages.

PyPI wheel metadata for cp313 Windows lists OR-Tools 9.15.6755, PyTorch 2.16.0, scikit-learn 1.10.0, NumPy 2.6.0 and SciPy 1.18.1. Sentence Transformers 6.3.0, Transformers 5.27.1 and LangGraph 1.3.6 publish universal wheels accepting 3.13. Wheel availability alone does not verify a working dependency combination. The base project venv contained none of these. System Anaconda packages remain separate.

Sources: [OR-Tools](https://pypi.org/project/ortools/), [LangGraph](https://pypi.org/project/langgraph/), [MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2).
