"""Use a local Java toolchain when available. Offline mode also works without it."""
import os
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parent


class Planner:
    def __init__(self, use_java=True):
        self.java = None
        self.classes = ROOT / ".build"
        if not use_java:
            return
        paths = []
        if os.getenv("JAVA_HOME"):
            paths.append(Path(os.environ["JAVA_HOME"]) / "bin")
        if os.name == "nt":
            base = Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Java"
            paths.extend(sorted(base.glob("jdk-*/bin"), reverse=True))
        if shutil.which("javac"):
            paths.append(Path(shutil.which("javac")).parent)
        for folder in dict.fromkeys(paths):
            javac = shutil.which("javac", path=str(folder))
            java = shutil.which("java", path=str(folder))
            if not javac or not java:
                continue
            try:
                self.classes.mkdir(exist_ok=True)
                subprocess.run([javac, "--release", "17", "-d", str(self.classes),
                                str(ROOT / "Reorder.java")],
                               capture_output=True, check=True, timeout=8)
                self.java = java
                if self.gaps([(3, 8)]) == [5] and self.java:
                    break
            except (OSError, subprocess.SubprocessError):
                self.java = None

    def gaps(self, pairs):
        if self.java and pairs:
            payload = "".join(f"{count} {limit}\n" for count, limit in pairs)
            try:
                result = subprocess.run([self.java, "-cp", str(self.classes), "Reorder"],
                                        input=payload, text=True, capture_output=True,
                                        check=True, timeout=5)
                values = list(map(int, result.stdout.split()))
                if len(values) == len(pairs):
                    return values
            except (OSError, subprocess.SubprocessError, ValueError):
                pass
            self.java = None
            print("Java unavailable. Continuing with Python reorder calculations.")
        return [max(0, limit - count) for count, limit in pairs]
