import type { TranslateSegment } from "./ipc";

/**
 * 片段在原文/译文里的字符区间。
 *
 * 偏移是 **UTF-16 code unit**（JS 字符串下标），可以直接与
 * `textarea.selectionStart`、`Range` 的偏移对齐。
 */
export interface AlignedSegment {
  sourceStart: number;
  sourceEnd: number;
  targetStart: number;
  targetEnd: number;
}

/**
 * 把后端返回的片段范围整理成可用于高亮的区间。
 *
 * 位置**直接采用后端给的 UTF-16 下标**，不再用 `indexOf` 猜：
 * 重复句子、CRLF、前后空格、emoji 都不会让高亮漂移。
 *
 * 每个片段都会做一次自检：范围必须落在文本内、顺序不能倒退、
 * `slice` 出来的内容必须与片段文本一致。任何一项不满足就**跳过该片段**
 * （宁可不亮，也不亮错位置）。
 */
export function alignSegments(
  input: string,
  output: string,
  segments: TranslateSegment[],
): AlignedSegment[] {
  const out: AlignedSegment[] = [];
  let lastSource = 0;
  let lastTarget = 0;

  for (const seg of segments) {
    const sourceSlice = input.slice(seg.sourceStart, seg.sourceEnd);
    const targetSlice = output.slice(seg.targetStart, seg.targetEnd);
    // 后端切片段时会把 CRLF 归一成 LF，但范围是映射回原文的；
    // 所以原文比较时允许 `\r\n` / `\r` 的差异，位置本身仍然精确。
    const sourceMatches =
      sourceSlice === seg.source ||
      sourceSlice.replace(/\r\n?/g, "\n") === seg.source;

    const ok =
      Number.isInteger(seg.sourceStart) &&
      Number.isInteger(seg.sourceEnd) &&
      Number.isInteger(seg.targetStart) &&
      Number.isInteger(seg.targetEnd) &&
      seg.sourceStart >= lastSource &&
      seg.sourceEnd >= seg.sourceStart &&
      seg.sourceEnd <= input.length &&
      seg.targetStart >= lastTarget &&
      seg.targetEnd >= seg.targetStart &&
      seg.targetEnd <= output.length &&
      sourceMatches &&
      targetSlice === seg.target;

    if (!ok) continue;

    lastSource = seg.sourceEnd;
    lastTarget = seg.targetEnd;

    const base: AlignedSegment = {
      sourceStart: seg.sourceStart,
      sourceEnd: seg.sourceEnd,
      targetStart: seg.targetStart,
      targetEnd: seg.targetEnd,
    };
    out.push(...refineByClauses(input, output, base));
  }

  return out;
}

/** 逗号/分号类分隔符。句末标点由后端的片段切分负责，这里不重复处理。 */
const CLAUSE_SEPARATORS = new Set([",", "，", ";", "；", "、"]);

interface Atom {
  start: number;
  end: number;
}

/**
 * 按逗号/分号切出子句，保留分隔符本身（高亮时不会把逗号留在外面）。
 */
function splitAtoms(text: string): Atom[] {
  const out: Atom[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (!CLAUSE_SEPARATORS.has(text[i])) continue;
    let end = i + 1;
    // 连续分隔符与空白并进同一个子句
    while (
      end < text.length &&
      (CLAUSE_SEPARATORS.has(text[end]) || /\s/.test(text[end]))
    ) {
      end++;
    }
    if (text.slice(start, end).trim()) out.push({ start, end });
    start = end;
    i = end - 1;
  }
  if (text.slice(start).trim()) out.push({ start, end: text.length });
  return out;
}

/**
 * 在一对片段内部做子句级对齐。
 *
 * - 子句数相同：按顺序一一对应（tag 列表/列举句最常见，也是这里最准的情况）
 * - 子句数不同：按长度比例做一次 DP，允许 1:1 / 2:1 / 1:2 合并
 * - 任一侧没有可切分的子句：保持原片段
 *
 * 不做到词级：中英文词对齐需要独立的对齐模型，成本远大于收益；
 * 选中一个词时高亮它所在的子句，已经能看清对应关系。
 */
function refineByClauses(
  input: string,
  output: string,
  base: AlignedSegment,
): AlignedSegment[] {
  const srcText = input.slice(base.sourceStart, base.sourceEnd);
  const tgtText = output.slice(base.targetStart, base.targetEnd);
  const srcAtoms = splitAtoms(srcText);
  const tgtAtoms = splitAtoms(tgtText);

  if (srcAtoms.length <= 1 || tgtAtoms.length <= 1) return [base];

  let groups: [number, number, number, number][];

  if (srcAtoms.length === tgtAtoms.length) {
    groups = srcAtoms.map((_, i) => [i, i + 1, i, i + 1]);
  } else {
    groups = alignByLength(srcAtoms, tgtAtoms, tgtText.length / Math.max(1, srcText.length));
    if (groups.length === 0) return [base];
  }

  return groups.map(([si, ei, sj, ej]) => ({
    sourceStart: base.sourceStart + srcAtoms[si].start,
    sourceEnd: base.sourceStart + srcAtoms[ei - 1].end,
    targetStart: base.targetStart + tgtAtoms[sj].start,
    targetEnd: base.targetStart + tgtAtoms[ej - 1].end,
  }));
}

const atomLength = (atoms: Atom[], from: number, to: number) =>
  atoms[to - 1].end - atoms[from].start;

/**
 * 长度比例 DP：源子句与目标子句长度之比应当接近整段的比例。
 * 只允许 1:1 / 2:1 / 1:2 三种合并，避免出现「一整个段落对一句话」。
 */
function alignByLength(
  src: Atom[],
  tgt: Atom[],
  ratio: number,
): [number, number, number, number][] {
  const n = src.length;
  const m = tgt.length;
  const INF = Number.POSITIVE_INFINITY;
  const dp = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(INF));
  type Back = { pi: number; pj: number; si: number; sj: number };
  const back = Array.from({ length: n + 1 }, () =>
    Array<Back | null>(m + 1).fill(null),
  );
  dp[0][0] = 0;

  const cost = (si: number, sj: number, i: number, j: number) => {
    const s = atomLength(src, si, i);
    const t = atomLength(tgt, sj, j);
    return Math.abs(Math.log((t + 1) / (s * ratio + 1)));
  };

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const options: { pi: number; pj: number; si: number; sj: number; pen: number }[] = [
        { pi: i - 1, pj: j - 1, si: i - 1, sj: j - 1, pen: 0 },
      ];
      if (i >= 2) {
        options.push({ pi: i - 2, pj: j - 1, si: i - 2, sj: j - 1, pen: 0.15 });
      }
      if (j >= 2) {
        options.push({ pi: i - 1, pj: j - 2, si: i - 1, sj: j - 2, pen: 0.15 });
      }

      for (const o of options) {
        if (dp[o.pi][o.pj] === INF) continue;
        const next = dp[o.pi][o.pj] + cost(o.si, o.sj, i, j) + o.pen;
        if (next < dp[i][j]) {
          dp[i][j] = next;
          back[i][j] = { pi: o.pi, pj: o.pj, si: o.si, sj: o.sj };
        }
      }
    }
  }

  if (dp[n][m] === INF) return [];

  const groups: [number, number, number, number][] = [];
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const b = back[i][j];
    if (!b) return [];
    groups.unshift([b.si, i, b.sj, j]);
    i = b.pi;
    j = b.pj;
  }

  return i === 0 && j === 0 ? groups : [];
}

export type AlignSide = "source" | "target";

/**
 * 选区落在哪些片段上（闭区间下标）。
 *
 * 选中一个词，就返回它所在的整句；跨句选择返回覆盖到的所有片段。
 * 空选区（只是点了一下）返回 `null` —— 这时不该高亮任何东西。
 */
export function segmentsInRange(
  aligned: AlignedSegment[],
  side: AlignSide,
  start: number,
  end: number,
): [number, number] | null {
  if (end <= start || aligned.length === 0) return null;

  let first = -1;
  let last = -1;
  for (let i = 0; i < aligned.length; i++) {
    const a = aligned[i];
    const from = side === "source" ? a.sourceStart : a.targetStart;
    const to = side === "source" ? a.sourceEnd : a.targetEnd;
    if (end > from && start < to) {
      if (first < 0) first = i;
      last = i;
    }
  }

  return first < 0 ? null : [first, last];
}
