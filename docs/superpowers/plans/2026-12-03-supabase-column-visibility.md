# Supabase Explorer Column Visibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users choose which of up to 30 returned columns appear in the Supabase Explorer records table, without changing queries or database data.

**Architecture:** Keep a per-table selected-column list in `explorerState`. Add a small local control group in the Supabase section and filter only the keys passed to `renderExplorerRows` for the records target; metadata tables, record-detail JSON, CSV and JSON copy remain unchanged. Use a pure helper for visible-key calculation so it can be tested with Node's built-in test runner without adding dependencies.

**Tech Stack:** Existing vanilla JavaScript, HTML, CSS, Node.js built-in `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-03-supabase-column-visibility-design.md`

## Global Constraints
- No SQL query, database record, schema, permission, or RLS policy may be modified.
- Selection is local to the current table and resets to all columns when the table changes.
- Default selection includes all columns currently rendered, with the existing 30-column cap.
- Detail view and CSV/JSON exports remain complete and unchanged.
- Use safe DOM APIs; do not insert untrusted column names or values as HTML.

## Review Focus
- Empty selection: show a clear message and keep controls available; test empty visible-key result.
- Partial/missing columns in a response: ignore missing selected keys; test unknown selected names.
- Wide table: preserve existing 30-column display cap; test 31+ keys.
- Page/filter/sort changes: selection must remain stable; verify event/state flow.
- Table switch: reset to all columns for the new table; verify reset behavior.

---

### Task 1: Add testable column-selection logic

**Files:**
- Create: `tests/supabase-column-visibility.test.cjs`
- Modify: `www/js/supabase-database.js`
- Modify: `package.json`

**Interfaces:**
- Produce `getVisibleExplorerColumns(keys, selectedColumns)`: returns the first 30 keys when selection is null/uninitialized; otherwise returns only keys present in both the first 30 keys and the selected list, preserving original column order.
- Add `selectedColumns: null` to `explorerState`; null means default/all columns.

- [ ] **Step 1: Write failing Node tests** for default selection, partial selection/order, empty selection, unknown selected columns, and the 30-column cap.
- [ ] **Step 2: Run tests and confirm RED** using `node --test tests/supabase-column-visibility.test.cjs`; failures must be caused by the missing helper.
- [ ] **Step 3: Implement the pure helper** in `www/js/supabase-database.js` and add `selectedColumns: null` to state.
- [ ] **Step 4: Add the script** `"test:supabase-columns": "node --test tests/supabase-column-visibility.test.cjs"` to `package.json`.
- [ ] **Step 5: Run the focused tests** and confirm all pass.

### Task 2: Add the selection controls and visual rendering

**Files:**
- Modify: `www/sections/supabase.html`
- Modify: `www/js/supabase-database.js`
- Modify: `www/css/style.css`

**Interfaces:**
- Controls: `supabaseExplorerColumnOptions`, `supabaseExplorerSelectAllColumns`, `supabaseExplorerClearColumns`.
- Add methods `renderExplorerColumnOptions(keys)`, `setExplorerSelectedColumns(keys)`, and `updateExplorerColumnSelection()`.
- Selection applies only when rendering `supabaseExplorerRecordResults`; all other render targets remain unchanged.

- [ ] **Step 1: Add markup tests** to verify all three control IDs exist in `www/sections/supabase.html`.
- [ ] **Step 2: Run the focused test and confirm RED** for missing controls.
- [ ] **Step 3: Add a compact fieldset/label group** below the record-filter controls with a checkbox list and the two requested buttons.
- [ ] **Step 4: Render checkbox labels using DOM creation and `textContent`; wire changes to selected-column state and refresh the current page locally without a database request.**
- [ ] **Step 5: Update `renderExplorerRows`** so only the records target applies `getVisibleExplorerColumns`; when none are selected, show a clear message in the records area while keeping the controls visible.
- [ ] **Step 6: Add responsive CSS** for the checkbox list using existing project styles and mobile-friendly wrapping.
- [ ] **Step 7: Run focused tests** and inspect the generated markup/state behavior.

### Task 3: Preserve selection through navigation and verify regressions

**Files:**
- Modify: `www/js/supabase-database.js`
- Modify: `tests/supabase-column-visibility.test.cjs`

- [ ] **Step 1: Add tests** that changing pages/filter/sort does not reset `selectedColumns`, and switching tables resets it to null.
- [ ] **Step 2: Run tests and confirm RED** for the table-switch behavior.
- [ ] **Step 3: Reset selection only in the existing table-change listener**; do not reset it in filter, sort, pagination, or clear-filters flows.
- [ ] **Step 4: Ensure initial load and subsequent page rendering keep checkbox state synchronized** with selected keys.
- [ ] **Step 5: Run `npm run test:supabase-columns` and the repository's existing build workflow; report any unavailable test/build commands honestly.**
- [ ] **Step 6: Review the diff** to confirm SQL strings, export methods, detail JSON, and permissions were not changed.
- [ ] **Step 7: Commit the completed implementation** after verification.

