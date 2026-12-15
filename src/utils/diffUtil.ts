import type { DiffLine, FileDiff } from "../types/git";

interface EditOp {
  type: "equal" | "add" | "del";
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

/**
 * Computes a line-by-line LCS diff between oldText and newText.
 */
function computeLineOps(oldLines: string[], newLines: string[]): EditOp[] {
  const n = oldLines.length;
  const m = newLines.length;

  // Guard for very large files: fall back to simple chunk replacement
  if (n * m > 180_000) {
    const ops: EditOp[] = [];
    oldLines.forEach((t, i) => ops.push({ type: "del", text: t, oldLine: i + 1, newLine: null }));
    newLines.forEach((t, i) => ops.push({ type: "add", text: t, oldLine: null, newLine: i + 1 }));
    return ops;
  }

  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const ops: EditOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      ops.push({ type: "equal", text: oldLines[i], oldLine: i + 1, newLine: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: "del", text: oldLines[i], oldLine: i + 1, newLine: null });
      i++;
    } else {
      ops.push({ type: "add", text: newLines[j], oldLine: null, newLine: j + 1 });
      j++;
    }
  }
  while (i < n) {
    ops.push({ type: "del", text: oldLines[i], oldLine: i + 1, newLine: null });
    i++;
  }
  while (j < m) {
    ops.push({ type: "add", text: newLines[j], oldLine: null, newLine: j + 1 });
    j++;
  }
  return ops;
}

export function computeUnifiedDiff(
  filePath: string,
  oldText: string | null,
  newText: string | null,
  staged = false,
  contextLines = 3
): FileDiff {
  const aText = oldText ?? "";
  const bText = newText ?? "";
  const oldLines = aText === "" ? [] : aText.replace(/\r\n/g, "\n").split("\n");
  const newLines = bText === "" ? [] : bText.replace(/\r\n/g, "\n").split("\n");

  const ops = computeLineOps(oldLines, newLines);
  let insertions = 0;
  let deletions = 0;

  const changedIndices: number[] = [];
  ops.forEach((op, idx) => {
    if (op.type === "add") {
      insertions++;
      changedIndices.push(idx);
    } else if (op.type === "del") {
      deletions++;
      changedIndices.push(idx);
    }
  });

  if (changedIndices.length === 0) {
    return {
      filePath,
      staged,
      insertions: 0,
      deletions: 0,
      lines: [],
      rawPatch: "",
    };
  }

  // Group into hunks with +/- contextLines
  const hunks: Array<{ start: number; end: number }> = [];
  for (const idx of changedIndices) {
    const s = Math.max(0, idx - contextLines);
    const e = Math.min(ops.length - 1, idx + contextLines);
    if (hunks.length === 0 || s > hunks[hunks.length - 1].end + 1) {
      hunks.push({ start: s, end: e });
    } else {
      hunks[hunks.length - 1].end = Math.max(hunks[hunks.length - 1].end, e);
    }
  }

  const lines: DiffLine[] = [
    { kind: "header", oldLineno: null, newLineno: null, content: `--- a/${filePath}` },
    { kind: "header", oldLineno: null, newLineno: null, content: `+++ b/${filePath}` },
  ];
  const rawParts: string[] = [`--- a/${filePath}`, `+++ b/${filePath}`];

  for (const h of hunks) {
    const slice = ops.slice(h.start, h.end + 1);
    const oldStart = slice.find((o) => o.oldLine !== null)?.oldLine ?? 0;
    const newStart = slice.find((o) => o.newLine !== null)?.newLine ?? 0;
    const oldCount = slice.filter((o) => o.type !== "add").length;
    const newCount = slice.filter((o) => o.type !== "del").length;
    const header = `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`;
    lines.push({ kind: "hunk", oldLineno: null, newLineno: null, content: header });
    rawParts.push(header);

    for (const op of slice) {
      if (op.type === "add") {
        lines.push({ kind: "add", oldLineno: null, newLineno: op.newLine, content: op.text });
        rawParts.push(`+${op.text}`);
      } else if (op.type === "del") {
        lines.push({ kind: "del", oldLineno: op.oldLine, newLineno: null, content: op.text });
        rawParts.push(`-${op.text}`);
      } else {
        lines.push({
          kind: "context",
          oldLineno: op.oldLine,
          newLineno: op.newLine,
          content: op.text,
        });
        rawParts.push(` ${op.text}`);
      }
    }
  }

  return {
    filePath,
    staged,
    insertions,
    deletions,
    lines,
    rawPatch: rawParts.join("\n"),
  };
}
