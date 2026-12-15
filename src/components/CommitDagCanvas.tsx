import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Crosshair, Maximize2, Minus, Plus, GitCommitHorizontal } from "lucide-react";
import type { CommitNode } from "../types/git";

interface CommitDagCanvasProps {
  commits: CommitNode[];
  currentIndex: number;
  selectedSha: string | null;
  highlightSha: string | null;
  onSelectCommit: (index: number, sha: string) => void;
}

interface PositionedNode {
  commit: CommitNode;
  index: number;
  lane: number;
  x: number;
  y: number;
  color: string;
}

const LANE_COLORS = [
  "#21ffc0", // lane 0: main neon mint
  "#38bdf8", // lane 1: feature cyan
  "#f59e0b", // lane 2: amber
  "#c084fc", // lane 3: violet
  "#fb7185", // lane 4: coral
  "#34d399", // lane 5: emerald
];

const X_STEP = 112;
const Y_STEP = 76;

/**
 * Deterministic topological lane layout:
 * - Spine traced from main/master (or HEAD) stays locked to lane 0.
 * - Side branches deterministically occupy non-overlapping lanes (1, -1, 2, -2, ...).
 */
function computeDagLayout(commits: CommitNode[]): PositionedNode[] {
  if (commits.length === 0) return [];

  const bySha = new Map<string, CommitNode>();
  commits.forEach((c) => bySha.set(c.sha, c));

  // Trace first-parent spine from main/master or HEAD so primary spine stays on lane 0
  const spineSet = new Set<string>();
  const mainTip =
    commits.find((c) => c.branches.includes("main") || c.branches.includes("master")) ??
    commits.find((c) => c.isHead) ??
    commits[commits.length - 1];

  let cursor: CommitNode | undefined = mainTip;
  while (cursor) {
    spineSet.add(cursor.sha);
    const firstParent: string | undefined = cursor.parents[0];
    cursor = firstParent ? bySha.get(firstParent) : undefined;
  }

  const laneBySha = new Map<string, number>();
  const activeLaneEnds = new Map<number, number>(); // lane -> last x index
  const candidateLanes = [1, -1, 2, -2, 3, -3, 4, -4];

  const pickFreeLane = (idx: number): number => {
    for (const lane of candidateLanes) {
      const lastUsed = activeLaneEnds.get(lane);
      if (lastUsed === undefined || idx - lastUsed > 1) {
        return lane;
      }
    }
    return 1;
  };

  // Count how many children reference a parent to know when a branch forks
  const childCount = new Map<string, number>();
  commits.forEach((c) => {
    c.parents.forEach((p) => {
      childCount.set(p, (childCount.get(p) ?? 0) + 1);
    });
  });

  const nodes: PositionedNode[] = [];

  commits.forEach((commit, idx) => {
    let lane = 0;
    if (spineSet.has(commit.sha)) {
      lane = 0;
    } else {
      const p0 = commit.parents[0];
      const p0Lane = p0 ? laneBySha.get(p0) : undefined;
      if (p0Lane !== undefined && p0Lane !== 0) {
        // Stay on same feature lane
        lane = p0Lane;
      } else {
        lane = pickFreeLane(idx);
      }
    }

    laneBySha.set(commit.sha, lane);
    activeLaneEnds.set(lane, idx);

    const colorIdx = lane === 0 ? 0 : (Math.abs(lane) % (LANE_COLORS.length - 1)) + 1;
    nodes.push({
      commit,
      index: idx,
      lane,
      x: 96 + idx * X_STEP,
      y: lane * Y_STEP,
      color: LANE_COLORS[colorIdx],
    });
  });

  return nodes;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export const CommitDagCanvas: React.FC<CommitDagCanvasProps> = ({
  commits,
  currentIndex,
  selectedSha,
  highlightSha,
  onSelectCommit,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 800, height: 500 });
  const [hoveredNode, setHoveredNode] = useState<{
    node: PositionedNode;
    screenX: number;
    screenY: number;
  } | null>(null);

  // Camera state stored in ref for smooth 60fps pan/zoom + React state for zoom readout
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const targetCameraRef = useRef<{ x: number; y: number; zoom: number } | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const draggingRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origCamX: number;
    origCamY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origCamX: 0, origCamY: 0 });
  const hoveredIndexRef = useRef<number | null>(null);
  const rippleRef = useRef<{ sha: string; startedAt: number } | null>(null);

  const nodes = useMemo(() => computeDagLayout(commits), [commits]);
  const nodeBySha = useMemo(() => {
    const map = new Map<string, PositionedNode>();
    nodes.forEach((n) => map.set(n.commit.sha, n));
    return map;
  }, [nodes]);

  // Trigger entrance ripple when a new commit is highlighted
  useEffect(() => {
    if (highlightSha) {
      rippleRef.current = { sha: highlightSha, startedAt: performance.now() };
    }
  }, [highlightSha]);

  // Observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, Math.floor(entry.contentRect.width));
        const h = Math.max(240, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitToView = useCallback(() => {
    if (nodes.length === 0) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x);
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y);
    }
    const graphW = Math.max(240, maxX - minX + 200);
    const graphH = Math.max(180, maxY - minY + 180);
    const zoom = Math.max(0.55, Math.min(1.15, Math.min(size.width / graphW, size.height / graphH)));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    targetCameraRef.current = {
      x: size.width / 2 - centerX * zoom,
      y: size.height / 2 - centerY * zoom,
      zoom,
    };
    setZoomPct(Math.round(zoom * 100));
  }, [nodes, size.width, size.height]);

  const centerOnNode = useCallback(
    (idx: number) => {
      const target = nodes[Math.max(0, Math.min(nodes.length - 1, idx))];
      if (!target) return;
      const zoom = Math.max(0.85, Math.min(1.15, cameraRef.current.zoom));
      targetCameraRef.current = {
        x: size.width * 0.56 - target.x * zoom,
        y: size.height * 0.5 - target.y * zoom,
        zoom,
      };
      setZoomPct(Math.round(zoom * 100));
    },
    [nodes, size.width, size.height]
  );

  // Fit whenever repo commit set resets or viewport size initializes
  const lastFirstShaRef = useRef<string | null>(null);
  const didInitialResizeFitRef = useRef(false);
  useEffect(() => {
    const firstSha = commits[0]?.sha ?? null;
    if (nodes.length === 0) return;

    const shouldSnapImmediate =
      firstSha !== lastFirstShaRef.current || !didInitialResizeFitRef.current;

    if (shouldSnapImmediate) {
      lastFirstShaRef.current = firstSha;
      if (size.width !== 800 || size.height !== 500) {
        didInitialResizeFitRef.current = true;
      }

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const n of nodes) {
        minX = Math.min(minX, n.x);
        maxX = Math.max(maxX, n.x);
        minY = Math.min(minY, n.y);
        maxY = Math.max(maxY, n.y);
      }
      const graphW = Math.max(240, maxX - minX + 180);
      const graphH = Math.max(180, maxY - minY + 180);
      const zoom = Math.max(
        0.58,
        Math.min(1.12, Math.min(size.width / graphW, size.height / graphH))
      );
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;
      cameraRef.current = {
        x: size.width / 2 - centerX * zoom,
        y: size.height / 2 - centerY * zoom,
        zoom,
      };
      targetCameraRef.current = null;
      setZoomPct(Math.round(zoom * 100));
    }
  }, [commits, nodes, size.width, size.height]);

  // Keep active playhead gently visible if it moves offscreen
  useEffect(() => {
    const active = nodes[currentIndex];
    if (!active) return;
    const cam = cameraRef.current;
    const sx = active.x * cam.zoom + cam.x;
    const margin = 90;
    if (sx < margin || sx > size.width - margin) {
      targetCameraRef.current = {
        x: size.width * 0.52 - active.x * cam.zoom,
        y: cam.y,
        zoom: cam.zoom,
      };
    }
  }, [currentIndex, nodes, size.width]);

  const screenToWorld = useCallback((sx: number, sy: number) => {
    const cam = cameraRef.current;
    return {
      wx: (sx - cam.x) / cam.zoom,
      wy: (sy - cam.y) / cam.zoom,
    };
  }, []);

  const findNodeAt = useCallback(
    (sx: number, sy: number): PositionedNode | null => {
      const { wx, wy } = screenToWorld(sx, sy);
      const hitRadius = 22 / Math.max(0.6, cameraRef.current.zoom);
      let closest: PositionedNode | null = null;
      let minDist = hitRadius;
      for (const n of nodes) {
        const d = Math.hypot(n.x - wx, n.y - wy);
        if (d < minDist) {
          minDist = d;
          closest = n;
        }
      }
      return closest;
    },
    [nodes, screenToWorld]
  );

  // Main 60fps Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const render = (now: number) => {
      // Smoothly interpolate camera if target is set
      if (targetCameraRef.current) {
        const cam = cameraRef.current;
        const tgt = targetCameraRef.current;
        cam.x += (tgt.x - cam.x) * 0.14;
        cam.y += (tgt.y - cam.y) * 0.14;
        cam.zoom += (tgt.zoom - cam.zoom) * 0.14;
        if (
          Math.abs(tgt.x - cam.x) < 0.4 &&
          Math.abs(tgt.y - cam.y) < 0.4 &&
          Math.abs(tgt.zoom - cam.zoom) < 0.002
        ) {
          cam.x = tgt.x;
          cam.y = tgt.y;
          cam.zoom = tgt.zoom;
          targetCameraRef.current = null;
        }
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.floor(size.width * dpr);
      const targetH = Math.floor(size.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Background obsidian canvas
      ctx.fillStyle = "#0a0a0a";
      ctx.fillRect(0, 0, size.width, size.height);

      const cam = cameraRef.current;

      // Subtle micro-engineering dot matrix grid
      const gridSpacing = 32 * cam.zoom;
      if (gridSpacing >= 12) {
        const offsetX = ((cam.x % gridSpacing) + gridSpacing) % gridSpacing;
        const offsetY = ((cam.y % gridSpacing) + gridSpacing) % gridSpacing;
        ctx.fillStyle = "rgba(250, 250, 250, 0.055)";
        for (let gx = offsetX; gx < size.width; gx += gridSpacing) {
          for (let gy = offsetY; gy < size.height; gy += gridSpacing) {
            ctx.fillRect(gx, gy, 1.2, 1.2);
          }
        }
      }

      // World transform
      ctx.save();
      ctx.translate(cam.x, cam.y);
      ctx.scale(cam.zoom, cam.zoom);

      // Horizontal baseline guide for main spine (lane 0)
      if (nodes.length > 0) {
        const firstX = nodes[0].x - 60;
        const lastX = nodes[nodes.length - 1].x + 120;
        ctx.beginPath();
        ctx.strokeStyle = "rgba(250, 250, 250, 0.045)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 6]);
        ctx.moveTo(firstX, 0);
        ctx.lineTo(lastX, 0);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Vertical playhead time-beam at currentIndex
      const activePlayheadNode = nodes[currentIndex];
      if (activePlayheadNode) {
        const beamGrad = ctx.createLinearGradient(
          activePlayheadNode.x,
          -260,
          activePlayheadNode.x,
          260
        );
        beamGrad.addColorStop(0, "rgba(33, 255, 192, 0)");
        beamGrad.addColorStop(0.5, "rgba(33, 255, 192, 0.16)");
        beamGrad.addColorStop(1, "rgba(33, 255, 192, 0)");
        ctx.strokeStyle = beamGrad;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(activePlayheadNode.x, -260);
        ctx.lineTo(activePlayheadNode.x, 260);
        ctx.stroke();
      }

      // Draw cubic Bezier edges (parent -> child)
      for (const node of nodes) {
        const isActiveCommit = node.index <= currentIndex;
        for (let pIdx = 0; pIdx < node.commit.parents.length; pIdx++) {
          const parent = nodeBySha.get(node.commit.parents[pIdx]);
          if (!parent) continue;

          const edgeActive = isActiveCommit && parent.index <= currentIndex;
          const isMergeEdge = pIdx > 0;
          const midX = (parent.x + node.x) / 2;

          ctx.beginPath();
          ctx.moveTo(parent.x, parent.y);
          ctx.bezierCurveTo(midX, parent.y, midX, node.y, node.x, node.y);

          if (edgeActive) {
            const strokeColor = isMergeEdge
              ? "#f59e0b"
              : node.lane === 0 && parent.lane === 0
                ? "#21ffc0"
                : node.lane !== 0
                  ? node.color
                  : parent.color;

            // Subtle glow pass for active edges
            ctx.save();
            ctx.strokeStyle = strokeColor;
            ctx.globalAlpha = 0.22;
            ctx.lineWidth = 6;
            ctx.stroke();
            ctx.restore();

            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = isMergeEdge ? 2.1 : 2.5;
            if (isMergeEdge) ctx.setLineDash([6, 4]);
            ctx.stroke();
            ctx.setLineDash([]);
          } else {
            ctx.strokeStyle = "rgba(250, 250, 250, 0.14)";
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 4]);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }

      // Draw commit nodes
      const pulse = 0.5 + 0.5 * Math.sin(now / 360);

      for (const node of nodes) {
        const isActive = node.index <= currentIndex;
        const isPlayhead = node.index === currentIndex;
        const isSelected = node.commit.sha === selectedSha;
        const isHovered = hoveredIndexRef.current === node.index;
        const isMerge = node.commit.isMerge;
        const baseRadius = isPlayhead ? 10.5 : isMerge ? 9.5 : 8;

        // Newly-created commit ripple animation
        if (rippleRef.current && rippleRef.current.sha === node.commit.sha) {
          const elapsed = now - rippleRef.current.startedAt;
          if (elapsed < 1200) {
            const t = elapsed / 1200;
            ctx.beginPath();
            ctx.arc(node.x, node.y, baseRadius + t * 38, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(33, 255, 192, ${(1 - t) * 0.85})`;
            ctx.lineWidth = 2.5 * (1 - t);
            ctx.stroke();
          } else {
            rippleRef.current = null;
          }
        }

        // Playhead radar pulse halo
        if (isPlayhead) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, baseRadius + 7 + pulse * 5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(33, 255, 192, ${0.09 + pulse * 0.08})`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(node.x, node.y, baseRadius + 4.5, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(33, 255, 192, 0.55)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Merge commit double-ring halo
        if (isMerge && isActive) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, baseRadius + 4, 0, Math.PI * 2);
          ctx.strokeStyle = "#f59e0b";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        // Hover / selected outer highlight
        if (isHovered || isSelected) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, baseRadius + 5.5, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(250, 250, 250, 0.45)";
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }

        // Node body
        ctx.beginPath();
        ctx.arc(node.x, node.y, baseRadius, 0, Math.PI * 2);
        if (isActive) {
          const fill = isPlayhead ? "#21ffc0" : isMerge ? "#f59e0b" : node.color;
          ctx.fillStyle = "#0e0e0e";
          ctx.fill();
          ctx.lineWidth = isPlayhead ? 3 : 2.4;
          ctx.strokeStyle = fill;
          ctx.stroke();

          // Glowing core dot
          ctx.beginPath();
          ctx.arc(node.x, node.y, isPlayhead ? 4.2 : 3.1, 0, Math.PI * 2);
          ctx.fillStyle = fill;
          ctx.fill();
        } else {
          // Future commit dimmed outline
          ctx.fillStyle = "#0a0a0a";
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = "rgba(250, 250, 250, 0.22)";
          ctx.stroke();
        }

        // Monospace short SHA & index stamp underneath node
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = isPlayhead
          ? "#21ffc0"
          : isActive
            ? "rgba(250, 250, 250, 0.65)"
            : "rgba(250, 250, 250, 0.22)";
        ctx.fillText(node.commit.shortSha, node.x, node.y + baseRadius + 8);

        // Branch & Tag Pill Badges above node
        const pills: Array<{ label: string; bg: string; border: string; text: string }> = [];
        if (node.commit.isHead) {
          pills.push({
            label: "HEAD",
            bg: "rgba(33, 255, 192, 0.16)",
            border: "rgba(33, 255, 192, 0.7)",
            text: "#21ffc0",
          });
        }
        node.commit.branches.forEach((b) => {
          const isMain = b === "main" || b === "master";
          pills.push({
            label: b,
            bg: isMain ? "rgba(33, 255, 192, 0.12)" : "rgba(56, 189, 248, 0.14)",
            border: isMain ? "rgba(33, 255, 192, 0.45)" : "rgba(56, 189, 248, 0.55)",
            text: isMain ? "#21ffc0" : "#38bdf8",
          });
        });
        node.commit.tags.forEach((t) => {
          pills.push({
            label: `⚑ ${t}`,
            bg: "rgba(245, 158, 11, 0.14)",
            border: "rgba(245, 158, 11, 0.5)",
            text: "#f59e0b",
          });
        });

        let pillY = node.y - baseRadius - 24;
        ctx.font = '600 10px "JetBrains Mono", monospace';
        for (const pill of pills) {
          const tw = ctx.measureText(pill.label).width;
          const pw = tw + 14;
          const ph = 18;
          const px = node.x - pw / 2;

          ctx.save();
          if (!isActive) ctx.globalAlpha = 0.42;
          drawRoundedRect(ctx, px, pillY, pw, ph, 5);
          ctx.fillStyle = "#121212";
          ctx.fill();
          ctx.fillStyle = pill.bg;
          ctx.fill();
          ctx.strokeStyle = pill.border;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = pill.text;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(pill.label, node.x, pillY + ph / 2 + 0.5);
          ctx.restore();

          pillY -= ph + 4;
        }
      }

      ctx.restore();
      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [nodes, nodeBySha, currentIndex, selectedSha, size.width, size.height]);

  // Pointer interactions (drag pan, click node, wheel zoom)
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    targetCameraRef.current = null;
    draggingRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origCamX: cameraRef.current.x,
      origCamY: cameraRef.current.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (draggingRef.current.active) {
      const dx = e.clientX - draggingRef.current.startX;
      const dy = e.clientY - draggingRef.current.startY;
      if (Math.hypot(dx, dy) > 4) draggingRef.current.moved = true;
      cameraRef.current.x = draggingRef.current.origCamX + dx;
      cameraRef.current.y = draggingRef.current.origCamY + dy;
      setHoveredNode(null);
      return;
    }

    const hit = findNodeAt(sx, sy);
    hoveredIndexRef.current = hit ? hit.index : null;
    if (hit) {
      setHoveredNode({ node: hit, screenX: sx, screenY: sy });
    } else {
      setHoveredNode(null);
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const wasMoved = draggingRef.current.moved;
    draggingRef.current.active = false;
    if (!wasMoved) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const hit = findNodeAt(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        onSelectCommit(hit.index, hit.commit.sha);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    targetCameraRef.current = null;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const cam = cameraRef.current;
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    const nextZoom = Math.max(0.4, Math.min(2.2, cam.zoom * factor));
    const scale = nextZoom / cam.zoom;
    cam.x = sx - (sx - cam.x) * scale;
    cam.y = sy - (sy - cam.y) * scale;
    cam.zoom = nextZoom;
    setZoomPct(Math.round(nextZoom * 100));
  };

  const adjustZoom = (delta: number) => {
    const cam = cameraRef.current;
    const nextZoom = Math.max(0.4, Math.min(2.2, cam.zoom + delta));
    const cx = size.width / 2;
    const cy = size.height / 2;
    const scale = nextZoom / cam.zoom;
    targetCameraRef.current = {
      x: cx - (cx - cam.x) * scale,
      y: cy - (cy - cam.y) * scale,
      zoom: nextZoom,
    };
    setZoomPct(Math.round(nextZoom * 100));
  };

  const activeCommit = commits[currentIndex];

  return (
    <div
      ref={containerRef}
      className="relative flex-1 h-full w-full overflow-hidden bg-[#0a0a0a] select-none"
    >
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          draggingRef.current.active = false;
          hoveredIndexRef.current = null;
          setHoveredNode(null);
        }}
        onWheel={handleWheel}
        className={`w-full h-full block ${hoveredNode ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"}`}
      />

      {/* Top Overlay Bar: Telemetry + Active Commit Summary + Legend (zero overlap) */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="tactile-card rounded-lg px-2.5 py-1.5 flex items-center gap-2 shrink-0">
            <GitCommitHorizontal className="w-3.5 h-3.5 text-[#21ffc0]" />
            <span className="micro-label">DAG TOPOLOGY</span>
            <span className="text-[#444444]">•</span>
            <span className="font-mono text-[11px] text-[#fafafa] tabular-nums">
              {commits.length} commits
            </span>
          </div>

          {activeCommit ? (
            <div className="tactile-card rounded-lg px-2.5 py-1.5 hidden xl:flex items-center gap-2 min-w-0 max-w-[320px]">
              <span className="font-mono text-[10px] text-[#21ffc0] font-semibold shrink-0">
                {activeCommit.shortSha}
              </span>
              <span className="text-[11px] text-[#d4d4d4] truncate">{activeCommit.summary}</span>
            </div>
          ) : null}
        </div>

        <div className="hidden md:flex items-center gap-3 tactile-card rounded-lg px-3 py-1.5 text-[10px] font-mono text-[#888888] shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#21ffc0]" />
            main / HEAD
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#38bdf8]" />
            feature
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full border border-[#f59e0b] flex items-center justify-center">
              <span className="w-1 h-1 rounded-full bg-[#f59e0b]" />
            </span>
            merge
          </span>
        </div>
      </div>

      {/* Bottom-Right Zoom & Camera Controls */}
      <div className="absolute bottom-3 right-3 flex items-center gap-1 tactile-card rounded-lg p-1">
        <button
          type="button"
          onClick={() => adjustZoom(-0.15)}
          className="p-1.5 rounded hover:bg-white/[0.08] text-[#aaaaaa] hover:text-[#fafafa] cursor-pointer"
          title="Zoom out"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="font-mono text-[10px] text-[#999999] px-1.5 tabular-nums w-10 text-center">
          {zoomPct}%
        </span>
        <button
          type="button"
          onClick={() => adjustZoom(0.15)}
          className="p-1.5 rounded hover:bg-white/[0.08] text-[#aaaaaa] hover:text-[#fafafa] cursor-pointer"
          title="Zoom in"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <div className="w-px h-4 bg-white/[0.1] mx-0.5" />
        <button
          type="button"
          onClick={() => centerOnNode(currentIndex)}
          className="p-1.5 rounded hover:bg-white/[0.08] text-[#aaaaaa] hover:text-[#21ffc0] cursor-pointer"
          title="Center on playhead commit"
        >
          <Crosshair className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={fitToView}
          className="p-1.5 rounded hover:bg-white/[0.08] text-[#aaaaaa] hover:text-[#fafafa] cursor-pointer"
          title="Fit full DAG to viewport"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Floating Hover Tooltip */}
      {hoveredNode ? (
        <div
          className="pointer-events-none absolute z-30 w-[280px] rounded-xl tactile-surface p-2.5 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.95)]"
          style={{
            left: Math.min(size.width - 294, Math.max(12, hoveredNode.screenX + 16)),
            top: Math.min(size.height - 130, Math.max(12, hoveredNode.screenY - 20)),
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-semibold text-[#21ffc0]">
              {hoveredNode.node.commit.shortSha}
            </span>
            <span className="font-mono text-[10px] text-[#777777] tabular-nums">
              #{String(hoveredNode.node.index + 1).padStart(3, "0")}
              {hoveredNode.node.commit.isMerge ? " • MERGE" : ""}
            </span>
          </div>
          <div className="mt-1 text-xs font-semibold text-[#fafafa] leading-snug line-clamp-2">
            {hoveredNode.node.commit.summary}
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-[#888888]">
            <span className="truncate max-w-[140px]">{hoveredNode.node.commit.authorName}</span>
            <span className="tabular-nums">
              <span className="text-[#21ffc0]">+{hoveredNode.node.commit.insertions}</span>
              <span className="mx-1 text-[#555555]">/</span>
              <span className="text-[#fb7185]">-{hoveredNode.node.commit.deletions}</span>
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
};
