"""Probe the actual Release from ECS without changing its shared proxy selection."""
import concurrent.futures
import contextlib
import os
from pathlib import Path
import re
import secrets
import signal
import socket
import subprocess
import sys
import tempfile
import time

SAMPLE = 256 * 1024
WORKERS = 8
ATTEMPTS = 3


def log(message):
    print(message, flush=True)


def local_routes(path, stack):
    import yaml

    nodes = yaml.safe_load(path.read_text())["proxies"]
    if not nodes:
        return []
    directory = stack.enter_context(tempfile.TemporaryDirectory(dir="/dev/shm"))
    password = secrets.token_hex(24)
    listeners, routes = [], []
    with contextlib.ExitStack() as reservations:
        for i, node in enumerate(nodes):
            sock = reservations.enter_context(socket.socket())
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
            listeners.append(dict(name=f"route-{i}", type="http", listen="127.0.0.1",
                                  port=port, proxy=node["name"]))
            routes.append(f"http://release:{password}@127.0.0.1:{port}")
        config = {"proxies": nodes, "listeners": listeners, "rules": ["MATCH,REJECT"],
                  "authentication": [f"release:{password}"], "log-level": "silent"}
        source = Path(directory, "config.yaml")
        source.write_text(yaml.safe_dump(config, allow_unicode=True))
    proc = stack.enter_context(subprocess.Popen(
        ["mihomo", "-d", directory, "-f", str(source)], stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    stack.callback(proc.kill)
    for _ in range(60):
        if proc.poll() is not None:
            break
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.1):
                source.unlink()
                return routes
        except OSError:
            time.sleep(0.05)
    raise RuntimeError("isolated listeners unavailable")


def request(url, route, output, probe):
    cmd = ["curl", "-q", "--noproxy", "", "--proto", "=https", "--proto-redir", "=https",
           "-fsL", "--connect-timeout", "5" if probe else "10",
           "--max-time", "9" if probe else "75", "-o", output]
    if probe:
        cmd += ["--range", f"0-{SAMPLE-1}", "--max-filesize", str(SAMPLE),
                "-D", "-", "-w", "%{http_code} %{size_download} %{time_starttransfer} %{time_total}"]
    else:
        cmd += ["--speed-limit", "131072", "--speed-time", "12"]
    return subprocess.run(cmd + [url], env={**os.environ, "https_proxy": route},
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)


def measure(url, route):
    result = request(url, route, os.devnull, True)
    if result.returncode:
        return None
    # Validate a real byte range. Never print redirect headers or signed URLs.
    headers, _, stats = result.stdout.rpartition(b"\n")
    match = re.search(rb"(?im)^content-range: bytes 0-(\d+)/(\d+)\s*$", headers)
    if not match or len(stats.split()) != 4:
        return None
    status, size, latency, total = map(float, stats.split())
    length = int(match[2])
    if status != 206 or size != SAMPLE or int(match[1])+1 != size or length < size:
        return None
    speed = size / max(0.02, total - latency)
    return latency + length / speed, latency, speed


def download(url, output, routes):
    log(f"Testing {len(routes)} ECS routes ({WORKERS} parallel, {SAMPLE//1024} KiB each)")
    ranked = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=WORKERS) as pool:
        probes = {pool.submit(measure, url, route): i for i, route in enumerate(routes)}
        for n, future in enumerate(concurrent.futures.as_completed(probes), 1):
            sample = future.result()
            if sample:
                ranked.append((*sample, probes[future]))
            if n % WORKERS == 0 or n == len(routes):
                log(f"Probed {n}/{len(routes)}, reachable {len(ranked)}")
    for attempt, (estimate, latency, speed, i) in enumerate(sorted(ranked)[:ATTEMPTS], 1):
        log(f"Route #{i+1}: first byte {latency:.2f}s, {speed/1024:.0f} KiB/s, "
            f"estimated {estimate:.1f}s. Download attempt {attempt}/{min(len(ranked), ATTEMPTS)}")
        started = time.monotonic()
        result = request(url, routes[i], output, False)
        if result.returncode == 0:
            log(f"Downloaded {os.path.getsize(output)} bytes in {time.monotonic()-started:.1f}s")
            return True
        log(f"Route #{i+1} failed (curl {result.returncode})")
        Path(output).unlink(missing_ok=True)
    return False


def main(url, output, config):
    default = os.environ.pop("RELEASE_DEFAULT_PROXY", "")
    with contextlib.ExitStack() as stack:
        routes = []
        if Path(config).is_file():
            try:
                routes = local_routes(Path(config), stack)
            except Exception:
                # YAML and proxy process diagnostics may contain credentials.
                log("Could not start isolated ECS routes. Testing configured proxy only.")
        if default:
            routes.append(default)
        return download(url, output, routes)


if __name__ == "__main__":
    # Unwind the stack and stop the private listeners if SSH disconnects.
    def stop(signum, _frame):
        sys.exit(128 + signum)

    signal.signal(signal.SIGHUP, stop)
    signal.signal(signal.SIGTERM, stop)
    sys.exit(0 if main(*sys.argv[1:]) else 42)
