import os, re, time
import ssl
from pathlib import Path
from typing import Protocol, Literal
import httpx
from pydantic import BaseModel, Field, ConfigDict


def load_provider_settings(path: Path) -> None:
    """Read simple KEY=value settings without overriding process configuration."""
    allowed = {
        "AI_PROVIDER",
        "OLLAMA_MODEL",
        "ALLOW_CLOUD",
        "GEMINI_MODEL",
        "GEMINI_FREE_TIER_CONFIRMED",
        "GEMINI_API_KEY",
        "MINILM_DIR",
        "LOCAL_EMBEDDINGS",
        "LOCAL_RERANKER",
    }
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        key, separator, value = line.partition("=")
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] in ("'", '"') and value[-1] == value[0]:
            value = value[1:-1]
        if separator and key in allowed and value:
            os.environ.setdefault(key, value)


load_provider_settings(Path(__file__).with_name(".env"))


class Item(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    content: str = Field(min_length=1, max_length=5000)
    answer: str | None = Field(None, max_length=2000)
    quotes: list[str] = Field(default_factory=list, max_length=8)
    sources: list[int] = Field(min_length=1, max_length=8)


class Generation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[Item] = Field(max_length=10)


class Output(BaseModel):
    generation: Generation
    tokens: int | None = Field(None, ge=0)


class Provider(Protocol):
    name: str

    def generate(self, system: str, prompt: str, *, private: bool = True) -> Output: ...


class Failure(Exception):
    pass


class Fixture:
    name = "test"

    def generate(self, system: str, prompt: str, *, private: bool = True) -> Output:
        return Output(
            generation=Generation(items=[Item(content="Test fixture", sources=[1])])
        )


class Remote:
    def __init__(self, name: Literal["ollama", "gemini"], model: str):
        self.name = name
        self.model = model

    def generate(self, system: str, prompt: str, *, private: bool = True) -> Output:
        if not re.fullmatch(r"[A-Za-z0-9._:-]{1,100}", self.model):
            raise Failure("unavailable")
        headers = {}
        if self.name == "gemini":
            if (
                private
                or os.getenv("ALLOW_CLOUD") != "1"
                or os.getenv("GEMINI_FREE_TIER_CONFIRMED") != "1"
                or self.model != "gemini-3.1-flash-lite"
                or not os.getenv("GEMINI_API_KEY")
            ):
                raise Failure("unavailable")
            headers["x-goog-api-key"] = os.environ["GEMINI_API_KEY"]
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
            payload = {
                "systemInstruction": {"parts": [{"text": system}]},
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {
                    "responseMimeType": "application/json",
                    "maxOutputTokens": 1024,
                },
            }
        else:
            if self.model.lower().endswith((":cloud", "-cloud")) or not local_available(
                self.model
            ):
                raise Failure("unavailable")
            url = "http://127.0.0.1:11434/api/chat"
            payload = dict(
                model=self.model,
                stream=False,
                format=Generation.model_json_schema(),
                messages=[
                    dict(role="system", content=system),
                    dict(role="user", content=prompt),
                ],
                options=dict(num_predict=2048),
            )
        attempts = 1 if self.name == "gemini" else 3
        for attempt in range(attempts):
            try:
                response = httpx.post(
                    url,
                    json=payload,
                    headers=headers,
                    verify=(
                        ssl.create_default_context() if self.name == "gemini" else True
                    ),
                    trust_env=False,
                    timeout=20,
                    follow_redirects=False,
                )
                if response.status_code == 429 or response.status_code >= 500:
                    if attempt == attempts - 1:
                        raise Failure(
                            "rate_limited"
                            if response.status_code == 429
                            else "unavailable"
                        )
                    time.sleep(0.25 * (2**attempt))
                    continue
                response.raise_for_status()
                data = response.json()
                if self.name == "gemini":
                    raw = data["candidates"][0]["content"]["parts"][0]["text"]
                    tokens = data.get("usageMetadata", {}).get("totalTokenCount")
                else:
                    raw = data["message"]["content"]
                    tokens = (
                        data["eval_count"] + data.get("prompt_eval_count", 0)
                        if "eval_count" in data
                        else None
                    )
                return Output(
                    generation=Generation.model_validate_json(raw), tokens=tokens
                )
            except httpx.TransportError:
                if attempt == attempts - 1:
                    raise Failure("unavailable") from None
            except httpx.HTTPStatusError:
                raise Failure("unavailable") from None
            except (ValueError, TypeError, KeyError, IndexError, AttributeError):
                raise Failure("invalid_response") from None
        raise Failure("unavailable")


def select_provider() -> Provider | None:
    name = os.getenv("AI_PROVIDER")
    if name == "test":
        return Fixture()
    if name == "ollama" and os.getenv("OLLAMA_MODEL"):
        return Remote("ollama", os.environ["OLLAMA_MODEL"])
    if (
        name == "gemini"
        and os.getenv("ALLOW_CLOUD") == "1"
        and os.getenv("GEMINI_MODEL")
        and os.getenv("GEMINI_API_KEY")
    ):
        return Remote("gemini", os.environ["GEMINI_MODEL"])
    return None


def local_available(model: str) -> bool:
    try:
        response = httpx.get(
            "http://127.0.0.1:11434/api/tags",
            timeout=2,
            trust_env=False,
            follow_redirects=False,
        )
        response.raise_for_status()
        return any(
            row.get("name") in {model, model + ":latest"}
            and not row.get("remote_host")
            and not row.get("remote_model")
            for row in response.json()["models"]
        )
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        return False
