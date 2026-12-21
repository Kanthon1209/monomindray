"""Run deterministic release routing checks without network or host config."""
import contextlib
import io
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import patch

routes = runpy.run_path(str(Path(__file__).with_name("release-routes.py")))
download = routes["download"]
sample = routes["SAMPLE"]


class ReleaseRoutes(unittest.TestCase):
    def test_rank_and_retry(self):
        calls = []
        def request(url, route, output, probe):
            if probe:
                if route == "offline":
                    return subprocess.CompletedProcess([], 35)
                if route == "html":
                    return subprocess.CompletedProcess([], 0, b"200 100 0.1 0.2")
                times = {"slow": "0.1 1.5", "fast": "0.2 0.3", "same-speed": "0.4 0.5"}
                data = f"Content-Range: bytes 0-{sample-1}/48523193\r\n\r\n206 {sample} {times[route]}"
                return subprocess.CompletedProcess([], 0, data.encode())
            calls.append(route)
            self.assertFalse(Path(output).exists())
            Path(output).write_bytes(b"part" if route == "fast" else b"complete")
            return subprocess.CompletedProcess([], 35 if route == "fast" else 0)

        with tempfile.TemporaryDirectory() as tmp, patch.dict(download.__globals__, request=request):
            output = Path(tmp, "asset")
            logs = io.StringIO()
            with contextlib.redirect_stdout(logs):
                self.assertTrue(download("url", output, ["offline", "html", "slow", "same-speed", "fast"]))
            self.assertEqual(calls, ["fast", "same-speed"])
            self.assertEqual(output.read_bytes(), b"complete")
            self.assertNotIn("same-speed", logs.getvalue())

    def test_exhaustion(self):
        calls = []
        def failed(url, route, output, probe):
            calls.append(route)
            return subprocess.CompletedProcess([], 56)

        with tempfile.TemporaryDirectory() as tmp, patch.dict(
            download.__globals__, request=failed, measure=lambda url, route: (1, 0.2, 1000)
        ):
            self.assertFalse(download("url", Path(tmp, "asset"), list(range(5))))
            self.assertEqual(calls, [0, 1, 2])


if __name__ == "__main__":
    unittest.main()
