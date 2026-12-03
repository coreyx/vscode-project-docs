---
status: approved
---

# Read-only mirror: repo docs that can't be changed from the vault

Each project gets a default sync rule for docs that have no `project-docs` property. It is either `sync` (two-way, as today) or `repo-to-vault` (a read-only mirror), and new links default to the mirror. Every `repo-to-vault` file is locked in the vault:
- **On disk:** the file is read-only.
- **In the vault:** any change to it, whether an edit, a delete or a rename, is undone on the next pass. An edit is kept as a conflict, so nothing is lost.

The plugin's side, which makes the lock obvious in Obsidian, is its own plan in the plugin's repo.

**Related documents**
- [Product](../vscode-project-docs/product.md)
- [Requirements](../vscode-project-docs/requirements.md)
- [Design](../vscode-project-docs/design.md)

## User Review Required

> [!IMPORTANT]
> **This changes REQ-8 of the main spec.** These changes are recorded here, not by reopening `requirements.md`, as for the folder-note plan:
> - **8.0.1:** a file with no `project-docs` property follows the project's default rule, which is `sync` unless the project sets `defaultRule`.
> - **AC 8.1:** a file with no property syncs both ways *in a project whose default is `sync`*.
> - **AC 8.3:** editing a `repo-to-vault` file in Obsidian leaves the repo unchanged. The next pass restores the repo's version in the vault and keeps the vault edit as a conflict. Today, the edit stays in the vault until the repo next changes.
> - **New AC 8.5:** deleting or renaming a `repo-to-vault` file in the vault leaves the repo unchanged, and the next pass puts the file back.
> - **New AC 8.6:** in a project whose default is `repo-to-vault`, a doc with no property is copied to the vault and locked. A note created in the vault's docs folder stays in the vault until it's marked `sync`.

> [!IMPORTANT]
> **A gap in today's `repo-to-vault` is fixed along the way.** Reading the planner shows that deleting or renaming a `repo-to-vault` note in the vault is carried out in the repo. The planner checks the rule for edits, but not for deletes or renames (`planKnown` and `detectRenames` in `packages/core/src/plan/plan.ts`). That contradicts REQ-8.0.1, and with the mirror as the default it would delete repo docs. TASK-4 fixes it, with tests.

> [!IMPORTANT]
> **Files in the vault become read-only.** Project Docs sets the read-only flag on each locked file. It clears the flag before each of its own writes, when a file's rule changes to `sync`, when a project switches to two-way, and on unlink. A new setting, `lockMirroredFiles`, turns the flag off and keeps everything else, in case another tool can't cope with it. With the flag on, Obsidian shows "Failed to save file" if a locked note is edited anyway. The plugin plan stops that from happening in Obsidian's own editor.

> [!NOTE]
> **The mode is a committed setting**, `settings.defaultRule` in `.project-docs.json`, like the other settings and the per-file rules. Everyone who links the repo gets the same default. A doc can still opt out either way with its own `project-docs` property.

> [!NOTE]
> **Existing links keep syncing both ways.** A project without `defaultRule` behaves as today. **Project Docs: Change Sync Mode…** switches it. Switching to the mirror runs one last two-way pass first, so no vault edit is lost.

> [!NOTE]
> **The product definition changes.** `product.md` describes two-way sync, "one person, one machine" and collaboration as a non-goal. TASK-13 revises it with you, as a conversation, during implementation.

> [!NOTE]
> **Out of scope:**
> - A mobile build of the plugin and testing Relay against read-only files, which are follow-ups.
> - OKF support, which belongs to the folder-note plan, `link-note-home`.

## Open Questions

None at this time. The prototype (TASK-1) can raise some. Implementation stops after it, to report.

## Proposed Changes

### Prototype

#### [NEW] `scratch/prototype-read-only.mjs` and `scratch/prototype-read-only.md`
- [x] **TASK-1:** Prototype read-only files before building on them. The scripts aren't shipped. Results go in `scratch/prototype-read-only.md`, and implementation stops after this task to report.
  - **Node and the OS,** on Windows, macOS and Linux (locally and in CI), and in WSL for a vault on a Windows drive:
    - Does `chmod(path, 0o444)` make a file read-only? Does the flag survive a git checkout of the repo side? (It shouldn't apply there: only vault files are locked.)
    - What fails on a read-only file: an atomic write (temp file renamed over it), a rename, a delete, and moving it to the trash with the `trash` package?
    - In WSL, does `chmod` on a `/mnt/c` file set Windows' read-only attribute, with and without the `metadata` mount option?
  - **Obsidian,** in a throwaway vault driven over its debug port:
    - typing in the editor;
    - the Properties panel;
    - renaming;
    - deleting to the system trash and to Obsidian's `.trash`;
    - moving to another folder;
    - another plugin's `vault.modify`.
    - For each, record what Obsidian shows and what ends up on disk.
  - **Result:** go, or go with changes (for example, `lockMirroredFiles` off by default on a platform where the flag doesn't hold), or stop.

### Rules and settings (core)

#### [MODIFY] `packages/core/src/rules/rules.ts`
- [ ] **TASK-2:** `readRule(markdown, fallback: SyncRule = "sync")`, which returns `fallback` when the property is absent, and `defaultRuleOf(settings)`. Attachments, which can't carry a property, follow the default too. Every caller passes the project's default: the planner's `repoRule` and `vaultRule`, the extension's rule status, and the CLI.

#### [MODIFY] `packages/core/src/records/types.ts`, `packages/vscode/schemas/project-docs.schema.json`
- [ ] **TASK-3:** Two new settings, read through `readCurrentSettings` like the others:
  - `defaultRule`: `"sync"` (the default when absent) or `"repo-to-vault"`. Any other value is an invalid setting, reported like an invalid rule, and nothing syncs until it's fixed.
  - `lockMirroredFiles`: `true` by default.

### Planning (core)

#### [MODIFY] `packages/core/src/plan/plan.ts`, `packages/core/src/plan/types.ts`
- [ ] **TASK-4:** Undo vault changes to `repo-to-vault` files.
  - **An edit,** with the repo unchanged: plan a `conflict` action. It writes the repo's version back to the vault and keeps the vault's version in the conflict store. This replaces the `repo-to-vault-edit` notice, which becomes a notice saying the edit was kept and the repo's version restored.
  - **A delete** (`planKnown`, repo the same, vault deleted): copy the repo's file back instead of moving the repo's copy to the trash. The rule is read from the repo's copy.
  - **A rename** (`detectRenames`, from the vault side): rename it back in the vault instead of renaming the repo's copy. A file moved into the private folder is the exception, and still detaches as today.
  - **Both** add a notice, so the Project Docs view and the plugin can say what happened.
- [ ] **TASK-5:** New vault notes under a `repo-to-vault` rule. In `planNew`, a vault file with no repo copy whose rule resolves to `repo-to-vault`, by default or explicitly, is recorded as vault-only.
  - Its reason, "the docs folder mirrors the repo; mark it `sync` to send it to the repo", is reported once as a `mirror-vault-note` notice.
  - Marking it `sync` sends it to the repo on the next pass, as any new note would.

#### [MODIFY] `packages/core/src/state/` (index entries)
- [ ] **TASK-6:** Each index entry records `locked: boolean`: the file is synced to the vault and its rule resolves to `repo-to-vault`.
  - Set whenever the planner reads the file's rule, so unchanged files aren't re-read every pass.
  - An index from before this change has no `locked` field. The first pass after the update reads every synced Markdown file's rule once to fill it in.
  - The index format version goes up by one, with a migration test.

### Locking files (core)

#### [MODIFY] `packages/core/src/sidefs/types.ts`, `packages/core/src/sidefs/node.ts`
- [ ] **TASK-7:** `SideFs.setWritable(key, writable)`, and `writable` in each scanned entry from the stat the scan already makes.
  - **On the vault side,** it uses `chmod`: `0o444` to lock, and the file's previous mode with owner write to unlock. On Windows, Node maps this to the read-only attribute.
  - **On the repo side,** it's never called.

#### [MODIFY] `packages/core/src/engine/engine.ts` (the executor)
- [ ] **TASK-8:** The executor keeps the flag in step with `locked`.
  - It unlocks a vault file before writing, renaming or trashing it, then locks it again if the action's update leaves it locked.
  - At the end of each pass, it locks any locked entry the scan found writable, such as after an editor or the user cleared the flag, and unlocks any unlocked entry found read-only.
  - Nothing is locked while `lockMirroredFiles` is off. Turning it off unlocks everything on the next pass.
  - A failure to change the flag is logged and reported once as a notice. It never fails the pass.
- [ ] **TASK-9:** `unlockAll(project)`, which clears the flag on every vault file the index records as locked. Unlinking and switching to two-way call it.

### The extension

#### [MODIFY] `packages/vscode/src/link/commands.ts`, `packages/vscode/src/link/flow.ts`
- [ ] **TASK-10:** Linking asks how the docs sync, as the flow's last step, which renumbers the titles to 1/4 through 4/4:
  - **Read-only mirror (Recommended):** "The repo is the source. Notes in the vault can be read, linked and searched, but not edited there."
  - **Two-way:** "Edit the docs in either app."
  - The choice is written to `settings.defaultRule`. Pressing Escape cancels linking, as at the other steps.

#### [MODIFY] `packages/vscode/src/sync/controller.ts`, `packages/vscode/package.json`
- [ ] **TASK-11:** **Project Docs: Change Sync Mode…** for a linked project.
  - It shows the current mode and offers the other one, saying what changes.
  - **To the mirror:** it runs a pass, sets `defaultRule: "repo-to-vault"`, and runs another pass, which locks the files. If the first pass leaves conflicts or held-back changes, it stops and lists them instead of switching.
  - **To two-way:** it sets `defaultRule: "sync"`, calls `unlockAll`, and runs a pass.

#### [MODIFY] `packages/vscode/src/rules/`, `packages/vscode/src/ui/`, `packages/cli/src/`
- [ ] **TASK-12:** Show the mode and the lock.
  - **The rule status bar item** says when a file's rule comes from the project default, as in "repo-to-vault (project default)". Its menu offers the explicit rules as today.
  - **The Project Docs view** labels a conflict from a restored vault edit "Edited in Obsidian; the repo's version was restored". Its actions are unchanged.
  - **`project-docs status`** prints the project's mode.

### Documentation

#### [MODIFY] `spec/vscode-project-docs/product.md`
- [ ] **TASK-13:** Revise the product definition with you, section by section:
  - the value proposition, adding the read-only mirror as the default way to have the docs in the vault;
  - the non-goals: Project Docs still doesn't co-edit, and when vault folders are shared through other tools, the mirror keeps their edits out of the repo;
  - the core journeys, adding the mirror;
  - the rule that the repo is primary stays.

#### [MODIFY] `packages/vscode/README.md`, `packages/vscode/media/walkthrough/link.md`
- [ ] **TASK-14:**
  - **README:** the two modes, what locking does and how to switch, the new rows in the rules table and the settings table (`defaultRule`, `lockMirroredFiles`), and what happens to a vault edit, delete or rename of a locked note.
  - **Walkthrough:** one sentence on the mode question in the link steps.

#### [MODIFY] `CHANGELOG.md`
- [ ] **TASK-15:** Unreleased entries:
  - **Added:** the read-only mirror, the default for new links.
  - **Changed:** `repo-to-vault` notes are locked, and vault edits to them are restored right away.
  - **Fixed:** deleting or renaming a `repo-to-vault` note in the vault no longer reaches the repo.

## Verification Plan

### Automated Tests

The repo's real suite, as for the main spec: Vitest for the core and the extension's unit tests, and the extension's integration tests in VS Code. Planning decides what happens to the user's files, so `plan.ts`'s new branches get close to full coverage. Elsewhere the targets are 70–85% lines and 60–80% branches on new code.

1. **Rules:** `readRule` with and without a fallback, and attachments following the default.
2. **Settings:** `defaultRule` absent, valid or invalid; `lockMirroredFiles`.
3. **Planner** (`plan.test.ts`), with the default `repo-to-vault`, and again with the rule set per file under a `sync` default:
   - a vault edit restores and keeps a conflict;
   - a vault delete is copied back, and the repo is untouched;
   - a vault rename is renamed back, and the repo is untouched;
   - a move into the private folder still detaches;
   - a new vault note stays vault-only and reports once;
   - marking it `sync` sends it;
   - an explicit `sync` doc in a mirrored project still syncs both ways;
   - a repo edit still reaches the vault.
4. **Index migration:** an old index gets `locked` filled in on the first pass.
5. **`setWritable` and the executor,** on the CI matrix (Windows, macOS, Linux and WSL):
   - locked files are read-only after a pass;
   - an update to a locked file succeeds;
   - a cleared flag is set again;
   - `lockMirroredFiles: false` unlocks;
   - `unlockAll` unlocks.
6. **Integration** (`link.test.ts`, `sync.test.ts`):
   - linking with each mode writes `defaultRule`;
   - Change Sync Mode in both directions, including the stop when a conflict is open.

### Manual Verification

Using the playground repo and its test vault:

1. **Link a new project and choose Read-only mirror.**
   - The docs should appear in the vault.
   - In File Explorer, `docs/guide.md` should have the read-only attribute set.
2. **Edit outside Obsidian.** Edit `docs/guide.md` in the vault with Notepad and save. Within a few seconds, the vault copy should be back to the repo's text. The Project Docs view should list the edit as "Edited in Obsidian; the repo's version was restored", with the edit kept.
3. **Delete in the vault.** Delete `docs/setup.md` in the vault. It should come back on the next pass, and `git status` in the repo should show nothing.
4. **Rename in the vault.** Rename `docs/guide.md` in the vault. It should be renamed back, and `git status` should show nothing.
5. **A new note.** Create `docs/idea.md` in the vault. It should stay there, and should not appear in the repo. Add `project-docs: sync` to it: it should appear in the repo.
6. **Opt one doc out.** Mark `docs/notes.md` in the repo `project-docs: sync`. It should become writable in the vault, and edits to it should sync both ways.
7. **Switch to two-way,** with **Project Docs: Change Sync Mode…**. Every vault file should become writable. Switch back: they should be locked again.
8. **Turn the flag off.** Set `lockMirroredFiles: false` and run Sync Now. The files should become writable, and an edit should still be restored.
9. **Unlink.** No vault file should be left read-only.
