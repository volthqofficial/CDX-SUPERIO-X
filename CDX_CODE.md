# CDX CODE project workspace

CDX CODE is mounted from the existing **Code** navigation item. Open a project card to enter its workspace; use **Projects** to return to the project gallery.

## What works in this browser build

- IDE, Hybrid, and Agents modes are integrated with the existing project gallery.
- Project files and folders are stored with their project in IndexedDB (with the app's existing localStorage fallback). Create, edit, save, search, rename/move, duplicate, delete, import, and download text files. Editor changes autosave; `Ctrl/Cmd+S` saves immediately.
- Hybrid mode has a draggable, keyboard-adjustable editor/agent divider, task queue, and direct manual file-change form. Changes are saved immediately to project storage and appear in local activity; they are not AI-generated or staged for approval.
- Agents mode provides role templates for task assignment. These are offline templates, not running agents. Task instructions can be queued and removed; the queue persists with the project. Activity can open files that still exist in the project.
- Preview renders a project HTML file in a sandboxed iframe.
- The project explorer searches names and text content. Tabs can be opened and closed.

This is a browser-managed project filesystem, not a connection to a user's operating-system folder. Browser storage can be cleared by the user or browser; download important files for backup. The editor is a lightweight plain-text editor and does not provide language services, syntax highlighting, completion, or source maps.

## Integrations that are not connected

This repository is a static frontend with no application API, execution sandbox, authentication service, or AI provider credentials. Accordingly:

- The AI command bar does not send prompts or project contents anywhere.
- Agent tasks are local queued notes only. There is no agent execution, model selection, proposed diff, approval workflow, or parallel orchestration.
- Terminal commands are not executed. Running arbitrary project commands from a browser would require an isolated, permissioned backend.
- Git/source control, diagnostics, tests, security scanning, deployment, and OS-folder synchronization are not connected.

To enable these capabilities, add authenticated server endpoints for provider selection and project-scoped context, an isolated job/terminal runner with explicit permissions and resource limits, and a reviewable change-set API. Store provider credentials server-side; never put API keys in browser code or local storage. Agent-generated changes should be staged as diffs and require explicit review before modifying project files.

## Run locally

From the repository root, serve the existing static app (rather than opening `index.html` directly, which may restrict browser storage):

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000`, choose **Code**, create or open a project, and use the mode bar to switch workspaces. Browser storage is isolated by origin.

Run the focused persistence and validation tests with `npm run test:code`.
