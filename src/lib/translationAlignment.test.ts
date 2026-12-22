import { describe, expect, it } from "vitest";
import { alignSegments, segmentsInRange } from "./translationAlignment";
import type { TranslateSegment } from "./ipc";

/**
 * 构造一个片段。长度用 JS `.length`（UTF-16），与后端返回的下标口径一致。
 */
function seg(
  source: string,
  target: string,
  sourceStart: number,
  targetStart: number,
): TranslateSegment {
  return {
    source,
    target,
    sourceStart,
    sourceEnd: sourceStart + source.length,
    targetStart,
    targetEnd: targetStart + target.length,
  };
}

describe("alignSegments", () => {
  it("直接使用后端给的 UTF-16 范围", () => {
    const aligned = alignSegments("Hello. World.", "你好。世界。", [
      seg("Hello.", "你好。", 0, 0),
      seg("World.", "世界。", 7, 3),
    ]);

    expect(aligned).toEqual([
      { sourceStart: 0, sourceEnd: 6, targetStart: 0, targetEnd: 3 },
      { sourceStart: 7, sourceEnd: 13, targetStart: 3, targetEnd: 6 },
    ]);
  });

  it("原文有空行/缩进时用后端范围，不靠 indexOf 猜", () => {
    const aligned = alignSegments("  第一段。\n\n第二段。", "第一段。第二段。", [
      seg("第一段。", "第一段。", 2, 0),
      seg("第二段。", "第二段。", 8, 4),
    ]);

    expect(aligned[0].sourceStart).toBe(2);
    expect(aligned[1].sourceStart).toBe(8);
  });

  it("重复片段各自使用自己的范围，不会都指向第一处", () => {
    const aligned = alignSegments("a a a", "甲 甲", [
      seg("a", "甲", 0, 0),
      seg("a", "甲", 2, 2),
    ]);

    expect(aligned.map((a) => a.sourceStart)).toEqual([0, 2]);
    expect(aligned.map((a) => a.targetStart)).toEqual([0, 2]);
  });

  it("CRLF 的原文范围按 UTF-16 计算", () => {
    const input = "第一行\r\n\r\n第二行";
    const output = "第一行\n\n第二行";
    const aligned = alignSegments(input, output, [
      seg("第一行", "第一行", 0, 0),
      seg("第二行", "第二行", 7, 5),
    ]);

    expect(aligned[1].sourceStart).toBe(7);
    expect(aligned[1].targetStart).toBe(5);
    expect(input.slice(aligned[1].sourceStart, aligned[1].sourceEnd)).toBe(
      "第二行",
    );
  });

  it("emoji 按两个 UTF-16 单位计算", () => {
    const input = "😀 你好";
    const aligned = alignSegments(input, "Hi", [seg("😀 你好", "Hi", 0, 0)]);

    expect(aligned[0]).toEqual({
      sourceStart: 0,
      sourceEnd: 5,
      targetStart: 0,
      targetEnd: 2,
    });
    expect(input.slice(0, 5)).toBe("😀 你好");
  });

  it("段落内部含 CRLF 时通过归一化校验，位置仍然精确", () => {
    const input = "line1\r\nline2";
    const aligned = alignSegments(input, "第二行", [
      {
        source: "line1\nline2",
        target: "第二行",
        sourceStart: 0,
        sourceEnd: 12,
        targetStart: 0,
        targetEnd: 3,
      },
    ]);

    expect(aligned).toEqual([
      { sourceStart: 0, sourceEnd: 12, targetStart: 0, targetEnd: 3 },
    ]);
  });

  it("范围越界或不匹配时跳过该片段，不静默亮错位置", () => {
    const aligned = alignSegments("abc", "甲乙", [
      // 越界
      {
        source: "abc",
        target: "甲乙",
        sourceStart: 0,
        sourceEnd: 99,
        targetStart: 0,
        targetEnd: 2,
      },
      // 范围对，但内容对不上
      {
        source: "abd",
        target: "甲乙",
        sourceStart: 0,
        sourceEnd: 3,
        targetStart: 0,
        targetEnd: 2,
      },
    ]);

    expect(aligned).toEqual([]);
  });

  it("一段 tag 列表按逗号细分成子句，选一个词不会高亮整段", () => {
    const aligned = alignSegments("cat, dog, bird", "猫，狗，鸟", [
      seg("cat, dog, bird", "猫，狗，鸟", 0, 0),
    ]);

    expect(aligned).toEqual([
      { sourceStart: 0, sourceEnd: 5, targetStart: 0, targetEnd: 2 },
      { sourceStart: 5, sourceEnd: 10, targetStart: 2, targetEnd: 4 },
      { sourceStart: 10, sourceEnd: 14, targetStart: 4, targetEnd: 5 },
    ]);
  });

  it("子句数对不上且另一侧只有一段时，退回整段", () => {
    const aligned = alignSegments("a, b", "甲乙", [seg("a, b", "甲乙", 0, 0)]);

    expect(aligned).toEqual([
      { sourceStart: 0, sourceEnd: 4, targetStart: 0, targetEnd: 2 },
    ]);
  });

  it("多段文本的空行与英文目标的空格不属于任何片段", () => {
    const input = "第一段。\n\n第二段。";
    const output = "First. Second.";
    const aligned = alignSegments(input, output, [
      seg("第一段。", "First.", 0, 0),
      seg("第二段。", "Second.", 6, 7),
    ]);

    // 空行（4..6）和空格（6..7）都不能被选中时误亮
    expect(segmentsInRange(aligned, "source", 4, 6)).toBeNull();
    expect(segmentsInRange(aligned, "target", 6, 7)).toBeNull();
    // 相邻片段各自的范围正确
    expect(aligned[1].sourceStart).toBe(6);
    expect(aligned[1].targetStart).toBe(7);
  });
});

describe("segmentsInRange", () => {
  const aligned = alignSegments("Hello. World.", "你好。世界。", [
    seg("Hello.", "你好。", 0, 0),
    seg("World.", "世界。", 7, 3),
  ]);

  it("选中一个词时返回它所在的整句", () => {
    // 选 "Wor"
    expect(segmentsInRange(aligned, "source", 7, 10)).toEqual([1, 1]);
  });

  it("跨句选择返回覆盖到的首尾片段", () => {
    expect(segmentsInRange(aligned, "source", 3, 10)).toEqual([0, 1]);
  });

  it("在译文一侧也用同一套下标", () => {
    expect(segmentsInRange(aligned, "target", 4, 6)).toEqual([1, 1]);
  });

  it("空选区不高亮", () => {
    expect(segmentsInRange(aligned, "source", 5, 5)).toBeNull();
  });
});
