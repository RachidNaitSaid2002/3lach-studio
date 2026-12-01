"""bwrap sandboxes for every step that runs code written by Claude (probe, stills, contact sheet, render) and for the
Claude Code run itself.

offline(): NO network (own net namespace, loopback only), $HOME replaced by an empty tmpfs, the project and the tools
read-only, write access only to the folders given. Used for node/Chrome steps.
claude_run(): network kept (Claude Code must reach the API), $HOME empty tmpfs, workspace bound at /work read-write,
nothing else from $HOME except the Claude Code binary (read-only)."""
import os, pathlib, shutil

HOME = pathlib.Path.home()
ROOT = pathlib.Path(__file__).resolve().parents[1]
NODE_DIR = pathlib.Path(os.path.realpath(shutil.which("node") or "/usr/bin/node")).parent.parent  # fnm install of node
SYSTEM = ["/usr", "/lib", "/lib64", "/bin", "/sbin", "/etc"]


def _base(home_tmp="/tmp/home"):
    a = ["bwrap", "--die-with-parent", "--new-session", "--unshare-pid", "--unshare-ipc", "--unshare-uts"]
    for d in SYSTEM:
        if os.path.exists(d):
            a += ["--ro-bind", d, d]
    a += ["--proc", "/proc", "--dev", "/dev", "--tmpfs", "/dev/shm", "--tmpfs", "/tmp", "--tmpfs", str(HOME), "--tmpfs", "/run"]
    return a


def offline(cmd, rw=(), ro=(), cwd=None, env=None):
    """argv to run `cmd` with no network and no $HOME. rw/ro: absolute paths to bind (same path inside)."""
    a = _base() + ["--unshare-net"]
    for p in [NODE_DIR, ROOT / "remotion", ROOT / "brand", ROOT / "assets", *ro]:
        a += ["--ro-bind", str(p), str(p)]
    for p in rw:
        a += ["--bind", str(p), str(p)]
    # webpack/remotion caches go to a tmpfs over node_modules/.cache (the project itself stays read-only)
    a += ["--tmpfs", str(ROOT / "remotion" / "node_modules" / ".cache")]
    e = {"HOME": "/tmp/home", "PATH": f"{NODE_DIR}/bin:/usr/bin:/bin", "LANG": "C.UTF-8", "TMPDIR": "/tmp", **(env or {})}
    a += ["--clearenv"]
    for k, v in e.items():
        a += ["--setenv", k, v]
    a += ["--dir", "/tmp/home"]
    if cwd:
        a += ["--chdir", str(cwd)]
    return a + ["--"] + list(cmd)


CLAUDE_BIN = pathlib.Path(os.path.realpath(HOME / ".local" / "bin" / "claude"))


def claude_run(cmd, work_in, work_out, secret_env, claude_bin=None, extra_ro=(), extra_rw=()):
    """(argv, env) to run Claude Code in a sandbox. Network ON (it must reach the API), everything else closed:
    $HOME and /run are empty tmpfs (no ~/.claude, no CLAUDE.md, no memory, no telegram.env, no project), only the
    inputs (read-only, /work/in), the output folder (/work/out) and the claude binary (read-only) are visible.
    The token is passed in the process ENVIRONMENT (never on the command line, so not visible in `ps`)."""
    a = _base()
    if os.path.isdir("/run/systemd/resolve"):  # DNS: /etc/resolv.conf points into /run
        a += ["--ro-bind", "/run/systemd/resolve", "/run/systemd/resolve"]
    a += ["--ro-bind", str(claude_bin or CLAUDE_BIN), "/opt/claude/claude",
          "--ro-bind", str(work_in), "/work/in", "--bind", str(work_out), "/work/out"]
    for src, dst in extra_ro:
        a += ["--ro-bind", str(src), str(dst)]
    for src, dst in extra_rw:
        a += ["--bind", str(src), str(dst)]
    a += ["--dir", "/tmp/home", "--dir", "/tmp/home/.claude", "--chdir", "/work"]
    env = {"HOME": "/tmp/home", "PATH": "/opt/claude:/usr/bin:/bin", "LANG": "C.UTF-8", "TMPDIR": "/tmp",
           "CLAUDE_CONFIG_DIR": "/tmp/home/.claude", "CLAUDE_CODE_DISABLE_CLAUDE_MDS": "1", "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1",
           "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1", "DISABLE_AUTOUPDATER": "1", "DISABLE_TELEMETRY": "1",
           "DISABLE_ERROR_REPORTING": "1", **secret_env}
    return a + ["--"] + list(cmd), env
