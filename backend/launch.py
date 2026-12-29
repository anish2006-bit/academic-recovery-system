"""Start the existing advanced environment and Vite from a single console."""

import argparse
import http.client
from importlib.util import find_spec
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
HOST = "127.0.0.1"
API = 8002  # Fixed by frontend/vite.config.ts
UI = 5173
VITE = ROOT / "frontend/node_modules/vite/bin/vite.js"


def ready(port: int) -> bool:
    connection = http.client.HTTPConnection(HOST, port, timeout=1)
    try:
        connection.request("GET", "/openapi.json" if port == API else "/")
        response = connection.getresponse()
        if response.status != 200:
            return False
        data = response.read(2_000_000)
        if port == UI:
            return b"/@vite/client" in data and b"<title>Academic Recovery" in data
        schema = json.loads(data)
        return (schema["info"]["title"] == "Academic Recovery"
                and "/api/ai/public-tutor" in schema["paths"])
    except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError):
        return False
    finally:
        connection.close()


def occupied(port: int) -> bool:
    with socket.socket() as probe:
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            probe.bind((HOST, port))
        except OSError:
            return True
    return False


def command(port: int) -> list[str]:
    if occupied(port):
        if ready(port):
            print(f"Reusing existing service on {port}.")
            return []
        raise RuntimeError(f"Port {port} is busy or reserved. Existing processes left alone.")
    if port == API:
        required = ("fastapi", "pydantic", "uvicorn", "httpx", "pypdf", "sqlalchemy",
                    "networkx", "langgraph", "ortools", "onnxruntime", "tokenizers")
        missing = [name for name in required if find_spec(name) is None]
        if missing:
            raise RuntimeError("Check backend/requirements-advanced.txt. Missing " + ", ".join(missing))
        return [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", HOST,
                "--port", str(API), "--no-access-log"]
    node = shutil.which("node")
    if not node or not VITE.is_file():
        raise RuntimeError("Restore Node.js and frontend dependencies from package-lock.json.")
    return [node, str(VITE), "--host", HOST, "--port", str(UI), "--strictPort"]


def main(check: bool = False) -> int:
    children: list[subprocess.Popen] = []
    try:
        commands = {port: command(port) for port in (API, UI)}
        if check:
            print("Preflight passed. No servers started.")
            return 0
        for port, args in commands.items():
            if not args:
                continue
            env = os.environ.copy()
            if port == UI:
                for key in ("GEMINI_API_KEY", "YOUTUBE_CAPTION_TOKEN", "DATABASE_URL"):
                    env.pop(key, None)
            process = subprocess.Popen(args, cwd=ROOT if port == API else ROOT / "frontend", env=env)
            children.append(process)
            deadline = time.monotonic() + 60
            while not ready(port):
                if process.poll() is not None or time.monotonic() >= deadline:
                    raise RuntimeError(f"Startup failed on {port}. Check dependency and port messages above.")
                time.sleep(0.3)
        print(f"Open http://{HOST}:{UI}/", flush=True)
        while children:
            if any(child.poll() is not None for child in children):
                raise RuntimeError("A launched service stopped. Check its console output.")
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    except (RuntimeError, OSError) as error:
        print(error, file=sys.stderr)
        return 1
    finally:
        for child in reversed(children):
            if child.poll() is None:
                child.terminate()
                child.wait(timeout=10)
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check ports and dependencies only")
    raise SystemExit(main(parser.parse_args().check))
