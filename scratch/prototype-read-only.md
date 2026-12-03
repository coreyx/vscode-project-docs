# Prototype: read-only files for the read-only mirror

Results of TASK-1 of `spec/read-only-mirror`, run on 2026-12-02. The scripts beside this file reproduce the filesystem cases:

- `prototype-read-only.mjs` for Node;
- `prototype-read-only.py` for Linux and WSL, where Node isn't installed. It makes the same system calls.

The Obsidian cases ran in a separate, throwaway Obsidian instance and vault driven over its debug port. Every case started from a fresh note locked with `chmod 0o444`.

**Result: go.** The plan holds. The findings below add two small plugin-side gaps, listed at the end.

## Files on disk

| Operation                                | Windows (Node 26)        | Linux (WSL, ext4)                 | WSL, on a Windows drive                             |
| ---------------------------------------- | ------------------------ | --------------------------------- | --------------------------------------------------- |
| `chmod 0o444`                            | Read-only attribute set  | Mode 444                          | Mode reads 555; Windows' read-only attribute is set |
| Direct write (an editor's save)          | Blocked (`EPERM`)        | Blocked                           | Blocked, from WSL and from Windows                  |
| Atomic write (temp file renamed over it) | **Blocked** (`EPERM`)    | Allowed; the new file is writable | Allowed; the new file is writable                   |
| Rename in place                          | Allowed; still read-only | Allowed                           | Allowed                                             |
| Move into the vault's `.trash`           | Allowed                  | Allowed                           | Allowed                                             |
| Delete                                   | Allowed                  | Allowed                           | Allowed                                             |
| `chmod 0o644`, then write                | Works                    | Works                             | Works                                               |

- **macOS** wasn't run here. It follows the same POSIX rules as Linux, and the CI tests for TASK-7 and TASK-8 cover it.
- **WSL:** the Windows drive was mounted without the `metadata` option. `chmod` still sets Windows' read-only attribute, so a Windows Obsidian can't save over a file locked from WSL.
- **Correction to the plan's wording:** the engine's vault trash isn't the `trash` package. It moves the file into the vault's `.trash` folder, which works on read-only files everywhere.

## Obsidian (1.13.7, Windows)

| Operation                                                         | What happened                                                                                                                                                     | On disk                                            |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Typing in the editor, no editor lock                              | The editor shows the typed text; autosave fails with "Failed to save file `<note>`. EPERM … Make a backup of the contents of this file now to avoid losing data." | Unchanged; the editor and the file now differ      |
| `fileManager.processFrontMatter` (what the Properties panel uses) | Throws `EPERM`; no notice from the API call                                                                                                                       | Unchanged                                          |
| `vault.modify`, `vault.process` (other plugins)                   | Throw `EPERM`                                                                                                                                                     | Unchanged                                          |
| `fileManager.renameFile`, in place or into another folder         | Succeeds                                                                                                                                                          | Moved; the file is still read-only at its new path |
| `vault.trash`, to `.trash` or the system trash                    | Succeeds                                                                                                                                                          | Moved to the trash                                 |

## The editor lock

A CodeMirror extension registered with `registerEditorExtension`. A `Compartment` holds `EditorState.readOnly.of(true)` and `EditorView.editable.of(false)`. It's switched on per file through `editorInfoField`.

- **Locked:** real typed input (inserted text, Enter, Backspace) changed nothing in the editor. No notice appeared, and the file was unchanged.
- **Unlocked:** the same input was typed into the editor and produced the "Failed to save file" notice.
- **Lifting the lock without reopening the note:** removing the note from the locked set and dispatching an empty transaction made the editor writable.
- **Reading view:** `setViewState` with `mode: "preview"` switched the note to reading view.
- **Which part does the work:** the editor's `contenteditable` attribute stayed `true`, so `EditorState.readOnly` is what blocks the input. The plugin should rely on it, and not on `EditorView.editable`.

## What this means for the plan

1. **The executor must clear the flag before writing on Windows**, as TASK-8 says. An atomic write fails there otherwise.
2. **The flag doesn't stop renames, moves or deletes,** on any platform or from Obsidian. TASK-4's undo is what protects against them.
3. **A locked file keeps its flag when it moves.**
   - Moved into the private folder, the note detaches and becomes vault-only. TASK-8's end-of-pass check must also unlock entries that are no longer locked, including vault-only ones.
   - Moved out of the project folder entirely, the engine never sees it again, so it would stay read-only. _Plugin gap:_ the plugin could clear the flag when a locked note is renamed out of its project.
4. **The Properties panel bypasses the editor lock.** Its edits fail with an error but no explanation. _Plugin gap:_ the plugin could make the Properties panel read-only for locked notes, for example with a CSS class on the view that disables its inputs.
