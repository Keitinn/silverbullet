"""Check the isolated release server against the exact JS built by make build-rs."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.error import URLError
from urllib.request import build_opener, ProxyHandler


ROOT = Path(__file__).resolve().parents[1]
SCREENS = {
    "client.js": "editor",
    "dashboard.js": "dashboard",
    "auth.js": "auth",
    "central.js": "auth",
    "setup.js": "setup",
}


def check_dictionary(asset, content):
    name = SCREENS[asset]
    path = ROOT / "client/i18n/dictionaries" / f"{name}.ja.json"
    rules = json.loads(path.read_text(encoding="utf-8"))
    # esbuild may emit Japanese as ASCII unicode escapes.
    code = re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m[1], 16)), content.decode())
    translations = (value for rule in rules for value in rule["messages"].values())
    if "sb-ja-language" not in code or not any(
        re.search("[ぁ-んァ-ヶ一-龯]", value) and value in code for value in translations
    ):
        raise RuntimeError(f"{asset}: missing language switch or {name} translations")


def check_server(server, url, bundle):
    http = build_opener(ProxyHandler({}))
    for _ in range(150):
        if server.poll() is not None:
            raise RuntimeError(f"server terminated with exit code {server.returncode}")
        try:
            with http.open(f"{url}/.ping", timeout=2):
                break
        except URLError:
            time.sleep(0.2)
    else:
        raise RuntimeError("server not ready")

    # Include split editor chunks, not just the five entrypoints.
    files = sorted(set(SCREENS) | {p.name for p in bundle.glob("*.js")})
    for filename in files:
        expected = (bundle / filename).read_bytes()
        with http.open(f"{url}/.client/{filename}", timeout=10) as response:
            received = response.read()
        if received != expected:
            raise RuntimeError(f"{filename}: embedded JS differs from the current build")
        if filename in SCREENS:
            check_dictionary(filename, received)
            print(f"PASS {filename}: Japanese UI, sha256={hashlib.sha256(received).hexdigest()}")
    print(f"PASS {len(files)} JavaScript files match the isolated release binary")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binary", type=Path, default=ROOT / "target/release/silverbullet")
    parser.add_argument("--bundle", type=Path, default=ROOT / "client_bundle")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="sb-ja-release-") as tmp:
        work = Path(tmp)
        binary = work / "silverbullet"
        shutil.copy2(args.binary, binary)
        data = work / "data"
        space = work / "space"
        data.mkdir()
        space.mkdir()
        (data / "users.json").write_text("{}")
        (data / "server.json").write_text('{"runtimeApi":false}')
        (data / "spaces.json").write_text(json.dumps({
            "demo": {"name": "Demo", "folder": str(space),
                     "binding": {"prefix": ""}, "access": "read"}
        }))
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        with subprocess.Popen(
            [str(binary), str(data), "-L", "127.0.0.1", "-p", str(port)],
            cwd=work,
            env={"HOME": tmp, "PATH": os.environ["PATH"], "SB_DISABLE_SERVICE_WORKER": "1"},
        ) as server:
            try:
                check_server(server, f"http://127.0.0.1:{port}", args.bundle / "client/.client")
            finally:
                server.terminate()
                try:
                    server.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    server.kill()


if __name__ == "__main__":
    main()
