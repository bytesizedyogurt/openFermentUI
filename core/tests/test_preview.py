"""The launcher a person starts openFerment with on a Mac (scripts/preview/, "Start openFerment.command").

The tools, the packages and the build are stand-ins that leave behind what the real ones do, so a start takes seconds.
The database, both schemas' migrations and the service are the real ones: a start that says it is ready has read the
projects from the test server's PostgreSQL. macOS itself is told by stand-ins for `uname`, `sw_vers` and `open`;
.github/workflows/mac-preview.yml runs the launcher on a real one.
"""
from __future__ import annotations

import json
import os
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import asyncpg
import pytest

from openferment_core import db
from openferment_core.db import as_async, migrate

REPO = Path(__file__).resolve().parents[2]
SERVER = as_async(os.environ.get("OPENFERMENT_TEST_DATABASE_URL", "").strip()
                  or "postgresql://openferment:openferment@127.0.0.1:5432/openferment_test")
READY = "openFerment is ready"
SECRET = "a-password-no-message-may-hold"


def _script(path: Path, body: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"#!/bin/bash\n{body}\n")
    path.chmod(0o755)


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Mac:
    """A folder as its ZIP is extracted, on a machine with a home of its own."""

    def __init__(self, tmp: Path) -> None:
        self.home = tmp / "home"
        self.state = self.home / "Application Support" / "openFerment"
        self.bin = tmp / "bin"
        self.said = tmp / "said"
        self.port = _free_port()
        self.home.mkdir()
        self.bin.mkdir()
        # Every command of the machine but the ones a clean Mac has none of.
        for folder in ("/usr/bin", "/bin"):
            for tool in Path(folder).iterdir():
                if tool.name not in {"docker", "node", "uv", "brew", "pnpm"} and not (self.bin / tool.name).is_symlink():
                    (self.bin / tool.name).symlink_to(tool)
        self.running: list[subprocess.Popen] = []

    def extract(self, name: str) -> Path:
        root = self.home / "My Downloads" / name
        shutil.copytree(REPO / "scripts" / "preview", root / "scripts" / "preview")
        shutil.copy(REPO / "Start openFerment.command", root)
        for file in ("package.json", "pnpm-lock.yaml", "index.html"):
            shutil.copy(REPO / file, root)
        core = root / "core"
        core.mkdir()
        (core / "openferment_core").symlink_to(REPO / "core" / "openferment_core")
        (core / "vendor").symlink_to(REPO / "core" / "vendor")
        for file in ("pyproject.toml", "uv.lock"):
            shutil.copy(REPO / "core" / file, core)
        return root

    def tools(self) -> None:
        """Node, uv and pnpm as a first start leaves them, each a stand-in that makes what the launcher looks for."""
        _script(self.bin / "node", f'''if [ "$1" = -p ]; then echo 22.0.0; exit; fi
echo "$2" >> "{self.said}"
case "$2" in
  install) mkdir -p node_modules/vite ;;
  build) [ ! -f break-build ] || exit 1; mkdir -p dist && printf '<div id="root"></div>' > dist/index.html ;;
esac''')
        _script(self.bin / "uv", f'''if [ "$1" = --version ]; then echo "uv 0.11.0"; exit; fi
echo sync >> "{self.said}"
mkdir -p .venv/bin
printf '#!/bin/bash\\nexec "{sys.executable}" "$@"\\n' > .venv/bin/python
chmod +x .venv/bin/python''')
        version = json.loads((REPO / "package.json").read_text())["packageManager"].removeprefix("pnpm@")
        pnpm = self.state / "tools" / f"pnpm-{version}" / "bin" / "pnpm.cjs"
        pnpm.parent.mkdir(parents=True, exist_ok=True)
        pnpm.write_text("")

    def macos(self, version: str = "15.1", arch: str = "arm64") -> None:
        for name, body in {"uname": f'case "$1" in -m) echo {arch} ;; *) echo Darwin ;; esac', "sw_vers": f"echo {version}",
                           "sysctl": "echo 0", "open": f'echo "open $*" >> "{self.said}"'}.items():
            (self.bin / name).unlink(missing_ok=True)
            _script(self.bin / name, body)

    def env(self, **more: str) -> dict[str, str]:
        keep = {k: v for k, v in os.environ.items() if k.startswith(("LANG", "LC_", "LD_LIBRARY"))}
        return {**keep, "HOME": str(self.home), "PATH": str(self.bin), "OPENFERMENT_PREVIEW_HOME": str(self.state), **more}

    def start(self, root: Path, *args: str, **env: str) -> subprocess.CompletedProcess:
        """A start that ends by itself."""
        return subprocess.run(["/bin/bash", str(root / "Start openFerment.command"), "--no-open", *args], cwd="/",
                              env=self.env(**env), stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=90)

    def serve(self, root: Path, url: str, *args: str) -> tuple[subprocess.Popen, str]:
        """A start that goes on serving, and what it said until it was ready."""
        out = self.home / f"out-{len(self.running)}"
        with out.open("w") as f:
            p = subprocess.Popen(["/bin/bash", str(root / "Start openFerment.command"), "--no-open", "--port", str(self.port),
                                  *args], cwd="/", env=self.env(OPENFERMENT_DATABASE_URL=url), stdin=subprocess.DEVNULL,
                                 stdout=f, stderr=subprocess.STDOUT)
        self.running.append(p)
        end = time.monotonic() + 90
        while time.monotonic() < end and p.poll() is None and "Log  " not in out.read_text():
            time.sleep(0.2)
        assert READY in out.read_text(), out.read_text()
        return p, out.read_text()

    def did(self) -> list[str]:
        return self.said.read_text().split("\n")[:-1] if self.said.exists() else []

    def log(self) -> str:
        return "".join(p.read_text() for p in sorted((self.state / "logs").glob("*.log")))


@pytest.fixture
def mac(tmp_path):
    made = Mac(tmp_path)
    yield made
    for p in made.running:
        if p.poll() is None:
            p.send_signal(signal.SIGTERM)
            p.wait(30)


@pytest.fixture
def empty():
    """The address of an empty database of the test server."""
    name = f"{SERVER.database}_preview_{os.getpid()}_{secrets.token_hex(3)}"
    url = migrate.create(name, SERVER)
    yield url.set(drivername="postgresql").render_as_string(hide_password=False)
    migrate.drop(name, SERVER)


def _sql(url: str, *statements: str) -> None:
    async def go():
        conn = await asyncpg.connect(url)
        try:
            for s in statements:
                await conn.execute(s)
        finally:
            await conn.close()

    db.run(go())


def _projects(port: int, name: str | None = None) -> list[dict]:
    at = f"http://127.0.0.1:{port}/api/projects"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    if name:
        opener.open(urllib.request.Request(at, json.dumps({"name": name, "by": "a person"}).encode(),
                                           {"content-type": "application/json"}), timeout=20)
    return json.load(opener.open(at, timeout=20))


def test_a_project_outlives_the_stop_and_the_folder(mac, empty):
    """Started from one folder, stopped, then started from another: the project is there, and nothing is made twice."""
    mac.tools()
    first, second = mac.extract("openFermentUI-1a"), mac.extract("a later version (2)")
    p, said = mac.serve(first, empty)
    assert f"http://127.0.0.1:{mac.port}/" in said and "a minute or two" in said
    assert _projects(mac.port, "Kept") and mac.did() == ["install", "sync", "build"]

    again = mac.start(first, OPENFERMENT_DATABASE_URL=empty)
    assert again.returncode == 0 and "running already" in again.stdout
    other = mac.start(second, OPENFERMENT_DATABASE_URL=empty)
    assert other.returncode == 1 and "Another version" in other.stderr and "--stop" in other.stderr
    assert p.poll() is None

    stop = mac.start(first, "--stop")
    assert stop.returncode == 0 and "stopped" in stop.stdout
    p.wait(20)
    with socket.socket() as s:
        assert s.connect_ex(("127.0.0.1", mac.port)) != 0

    p, _ = mac.serve(first, empty)
    assert mac.did() == ["install", "sync", "build"], "an unchanged folder was made again"
    p.send_signal(signal.SIGTERM)
    p.wait(30)
    mac.serve(second, empty)
    assert [x["name"] for x in _projects(mac.port)] == ["Kept"]


def test_a_launcher_killed_outright_leaves_nothing_in_the_way(mac, empty):
    mac.tools()
    root = mac.extract("one")
    p, _ = mac.serve(root, empty)
    p.kill()
    p.wait()
    mac.serve(root, empty)
    assert _projects(mac.port) == []


@pytest.mark.parametrize("before, words", [
    (("CREATE SCHEMA openferment", "CREATE TABLE openferment.projects (id int)"), "could not be brought up to date"),
    (("CREATE SCHEMA openferment", "CREATE TABLE openferment.alembic_version (version_num varchar(32))",
      "INSERT INTO openferment.alembic_version VALUES ('9999')"), "newer version"),
])
def test_a_failed_migration_is_never_called_a_success(mac, empty, before, words):
    _sql(empty, *before)
    mac.tools()
    out = mac.start(mac.extract("one"), "--port", str(mac.port), OPENFERMENT_DATABASE_URL=empty)
    assert out.returncode == 1 and words in out.stderr and "What to do:" in out.stderr and "The log: " in out.stderr
    assert READY not in out.stdout and "Starting openFerment" not in out.stdout
    assert not (mac.state / "lock").exists()


def test_a_port_in_use_is_named_and_its_program_left_alone(mac, empty):
    mac.tools()
    root = mac.extract("one")
    with socket.socket() as other:
        other.bind(("127.0.0.1", mac.port))
        other.listen()
        out = mac.start(root, "--port", str(mac.port), OPENFERMENT_DATABASE_URL=empty)
        assert out.returncode == 1 and f"Port {mac.port}" in out.stderr and "--port" in out.stderr
        assert READY not in out.stdout
        socket.create_connection(("127.0.0.1", mac.port), 2).close()


def test_the_env_file_is_read_and_never_written_or_repeated(mac):
    """An address in core/.env is the one used, unavailable or not, and neither it nor a key is shown."""
    mac.tools()
    root = mac.extract("one")
    env = root / "core" / ".env"
    held = (f"ANTHROPIC_API_KEY={SECRET}\n"
            f'OPENFERMENT_DATABASE_URL="postgresql://someone:{SECRET}@127.0.0.1:{_free_port()}/elsewhere"\n')
    env.write_text(held)
    out = mac.start(root)
    assert out.returncode == 1 and "elsewhere on 127.0.0.1" in out.stderr and READY not in out.stdout
    assert env.read_text() == held
    assert SECRET not in out.stdout + out.stderr + mac.log()


def test_the_always_on_hosts_database_is_left_alone(mac):
    mac.tools()
    out = mac.start(mac.extract("one"), OPENFERMENT_DATABASE_URL="postgresql://openferment@127.0.0.1:5432/openferment")
    assert out.returncode == 1 and "always-on" in out.stderr


def test_a_stopped_build_is_made_again(mac, empty):
    mac.tools()
    root = mac.extract("one")
    (root / "break-build").touch()
    out = mac.start(root, OPENFERMENT_DATABASE_URL=empty)
    assert out.returncode == 1 and "could not be built" in out.stderr and READY not in out.stdout
    (root / "break-build").unlink()
    mac.serve(root, empty)
    assert mac.did() == ["install", "sync", "build", "build"]


def test_a_clean_mac_is_told_of_docker_first(mac):
    """No Homebrew, no Docker, no tools: the official download is named, and nothing has been fetched or changed."""
    mac.macos()
    root = mac.extract("one")
    out = mac.start(root)
    assert out.returncode == 1 and "https://desktop.docker.com/mac/main/arm64/Docker.dmg" in out.stderr
    assert "Start openFerment.command" in out.stderr and "brew" not in out.stdout + out.stderr
    assert not (mac.state / "tools").exists() and mac.did() == []
    assert not [p for p in mac.home.iterdir() if p.name.startswith(".")]


def test_docker_that_does_not_come_up_ends_the_start(mac):
    mac.macos()
    mac.tools()
    _script(mac.bin / "docker", '[ "$1" = compose ]')
    app = mac.home / "Applications" / "Docker.app"
    app.mkdir(parents=True)
    out = mac.start(mac.extract("one"), OPENFERMENT_PREVIEW_DOCKER_WAIT="1")
    assert out.returncode == 1 and "has not come up" in out.stderr and READY not in out.stdout
    assert "open -a Docker" in mac.did()


@pytest.mark.parametrize("role, did", [
    # The role compose.yaml makes: the database is a container of this folder, stopped with Docker when the Mac restarts.
    ("openferment:openferment", ["open -a Docker", "docker start this-folders-db"]),
    # A server of a person's own: Docker has no part in it, and stays closed.
    (f"someone:{SECRET}", []),
])
def test_a_closed_docker_is_opened_for_this_folders_database(mac, role, did):
    mac.macos()
    mac.tools()
    (mac.home / "Applications" / "Docker.app").mkdir(parents=True)
    _script(mac.bin / "docker", f'''case "$1 $2" in
  "info ") grep -q "open -a Docker" "{mac.said}" ;;
  "compose ps") echo this-folders-db ;;
  "inspect -f") echo false ;;
  start*) echo "docker $*" >> "{mac.said}"; exit 1 ;;
esac''')
    out = mac.start(mac.extract("one"), OPENFERMENT_PREVIEW_DOCKER_WAIT="5",
                    OPENFERMENT_DATABASE_URL=f"postgresql://{role}@127.0.0.1:{_free_port()}/openferment_dev")
    assert out.returncode == 1 and READY not in out.stdout
    assert [x for x in mac.did() if "ocker" in x] == did
    assert ("This folder's database did not start" if did else "is unavailable") in out.stderr


def test_the_tools_are_asked_for_before_they_are_fetched(mac):
    mac.macos()
    out = mac.start(mac.extract("one"), OPENFERMENT_DATABASE_URL="postgresql://a@127.0.0.1:1/b")
    assert out.returncode == 1 and "were not downloaded" in out.stderr and "--yes" in out.stderr
    assert not (mac.state / "tools").exists()


@pytest.mark.parametrize("version, arch, words", [("13.6", "arm64", "macOS 14"), ("15.1", "x86_64", "Apple Silicon")])
def test_a_mac_it_cannot_serve_is_told_so(mac, version, arch, words):
    mac.macos(version, arch)
    out = mac.start(mac.extract("one"))
    assert out.returncode == 1 and words in out.stderr
