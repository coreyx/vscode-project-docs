"""Prototype for spec/read-only-mirror TASK-1, for Linux and WSL where Node isn't installed.

The same cases as prototype-read-only.mjs, through the same system calls Node makes on Linux.
Run by hand:

    python3 scratch/prototype-read-only.py <empty scratch folder>

On WSL, run it once on the Linux filesystem and once on a Windows drive (/mnt/c/...).
"""
import os
import sys

root = sys.argv[1] if len(sys.argv) > 1 else None
if not root:
    sys.exit("usage: python3 scratch/prototype-read-only.py <empty scratch folder>")
os.makedirs(root, exist_ok=True)
counter = 0


def locked_file():
    """Creates a fresh file, locks it with chmod 0o444 and returns its path."""
    global counter
    counter += 1
    file = os.path.join(root, f"note-{counter}.md")
    with open(file, "w") as f:
        f.write("repo text\n")
    os.chmod(file, 0o444)
    return file


def run(name, operation):
    """Runs one case and prints a single line describing the outcome."""
    try:
        left = operation()
        print(f"ok     {name}" + (f": {left}" if left else ""))
    except OSError as error:
        print(f"FAILED {name}: {error.strerror}")


def mode_case():
    file = locked_file()
    return f"mode {oct(os.stat(file).st_mode & 0o777)}, writable {os.access(file, os.W_OK)}"


def direct_write():
    file = locked_file()
    with open(file, "w") as f:
        f.write("vault edit\n")
    return "written"


def atomic_write():
    file = locked_file()
    temp = file + ".tmp"
    with open(temp, "x") as f:
        f.write("new repo text\n")
    os.rename(temp, file)
    return f"replaced, writable {os.access(file, os.W_OK)}"


def rename_in_place():
    file = locked_file()
    os.rename(file, file.replace(".md", " renamed.md"))
    return "renamed"


def move_to_trash():
    file = locked_file()
    trash = os.path.join(root, ".trash")
    os.makedirs(trash, exist_ok=True)
    os.rename(file, os.path.join(trash, os.path.basename(file)))
    return "moved"


def delete():
    os.unlink(locked_file())
    return "deleted"


def unlock_then_write():
    file = locked_file()
    os.chmod(file, 0o644)
    with open(file, "w") as f:
        f.write("after unlock\n")
    return f"writable {os.access(file, os.W_OK)}"


print(f"platform {sys.platform}")
run("chmod 0o444 makes the file read-only", mode_case)
run("direct write (what an editor's save does)", direct_write)
run("atomic write: temp file renamed over it (the engine's writeAtomic)", atomic_write)
run("rename in place", rename_in_place)
run("move into the vault's .trash folder (the engine's vault trash)", move_to_trash)
run("delete (unlink)", delete)
run("unlock with chmod 0o644, then write", unlock_then_write)
