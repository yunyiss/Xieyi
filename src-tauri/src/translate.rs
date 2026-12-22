/// 一个待翻译片段。
///
/// `paragraph` 表示它是某个段落的最后一段，拼接时后面应接换行而不是空格。
///
/// `source_start` / `source_end` 是**原文中的 UTF-16 下标**（半开区间），
/// 与 JS 字符串下标、`textarea.selectionStart` 完全一致。前端据此直接
/// 定位，不再用 `indexOf` 猜位置——重复句子、CRLF、前后空格都不会漂。
pub struct Segment {
    pub text: String,
    pub paragraph: bool,
    pub source_start: usize,
    pub source_end: usize,
}

/// 把长文本切成适合单次推理的片段。
///
/// 规则：
/// 1. 先按空行切段落；
/// 2. 段落超过 `max_chars` 时按句末标点再切，并按上限打包；
/// 3. 每个段落最后一片标记 `paragraph = true`，用来还原空行结构。
pub fn split_segments(input: &str, max_chars: usize) -> Vec<Segment> {
    let (normalized, offsets) = normalize(input);
    let mut out = Vec::new();

    let mut para_start = 0usize;
    let mut bounds = Vec::new();
    for (idx, _) in normalized.match_indices("\n\n") {
        bounds.push((para_start, idx));
        para_start = idx + 2;
    }
    bounds.push((para_start, normalized.len()));

    for (ps, pe) in bounds {
        let para = &normalized[ps..pe];
        let trimmed = para.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lead = para.len() - para.trim_start().len();
        let tstart = ps + lead;
        let tend = tstart + trimmed.len();

        if trimmed.chars().count() <= max_chars {
            out.push(Segment {
                text: trimmed.to_string(),
                paragraph: true,
                source_start: offsets[tstart],
                source_end: offsets[tend],
            });
            continue;
        }

        let sentences = split_sentences(trimmed);
        let mut buffer = String::new();
        let mut buf_start = 0usize;
        let mut buf_end = 0usize;

        for (sentence, s_start, s_end) in sentences {
            if !buffer.is_empty() && buffer.chars().count() + sentence.chars().count() > max_chars {
                out.push(Segment {
                    text: std::mem::take(&mut buffer),
                    paragraph: false,
                    source_start: offsets[tstart + buf_start],
                    source_end: offsets[tstart + buf_end],
                });
                buffer = String::new();
                buf_start = s_start;
            } else if buffer.is_empty() {
                buf_start = s_start;
            }
            buffer.push_str(&sentence);
            buf_end = s_end;
        }

        if !buffer.is_empty() {
            out.push(Segment {
                text: buffer,
                paragraph: true,
                source_start: offsets[tstart + buf_start],
                source_end: offsets[tstart + buf_end],
            });
        }
    }

    out
}

/// 把 `\r\n` / `\r` 归一成 `\n`，同时记录「归一化文本的字节位置 → 原文
/// UTF-16 位置」的映射。
///
/// 前端拿到的是 UTF-16 下标（JS 字符串），而 Rust 内部是 UTF-8 字节；
/// 这里一次性建好映射，后面切片段时就不用反复换算。
fn normalize(input: &str) -> (String, Vec<usize>) {
    let mut out = String::with_capacity(input.len());
    let mut starts: Vec<usize> = Vec::new();
    let mut u16pos = 0usize;
    let mut chars = input.chars().peekable();

    while let Some(c) = chars.next() {
        starts.push(u16pos);
        if c == '\r' {
            let width = if chars.peek() == Some(&'\n') {
                chars.next();
                2
            } else {
                1
            };
            out.push('\n');
            u16pos += width;
        } else {
            out.push(c);
            u16pos += c.len_utf16();
        }
    }

    // `offsets` 以「归一化文本的字节下标」为索引；只会查询字符边界，
    // 中间字节填该字符的起点即可。
    let mut offsets = vec![0usize; out.len() + 1];
    for (index, (byte, _)) in out.char_indices().enumerate() {
        offsets[byte] = starts[index];
    }
    offsets[out.len()] = u16pos;

    (out, offsets)
}

fn is_terminator(c: char) -> bool {
    matches!(c, '。' | '！' | '？' | '!' | '?' | '…' | '；' | ';')
}

/// 按句末标点切句，保留标点本身。返回 `(句子, 起始字节, 结束字节)`，
/// 字节下标相对传入的 `text`。
fn split_sentences(text: &str) -> Vec<(String, usize, usize)> {
    let mut out = Vec::new();
    let mut current = String::new();
    let mut current_start = 0usize;
    let mut chars = text.char_indices().peekable();

    while let Some((i, c)) = chars.next() {
        if current.is_empty() {
            current_start = i;
        }
        current.push(c);
        let mut end = i + c.len_utf8();

        let ends = is_terminator(c)
            || (c == '.' && chars.peek().map(|(_, n)| n.is_whitespace()).unwrap_or(true));

        if ends {
            // 吸收紧跟的引用/括号，避免把标点留在下一句开头
            while let Some(&(ni, n)) = chars.peek() {
                if matches!(
                    n,
                    '”' | '’' | '"' | '\'' | '」' | '』' | '）' | ')' | '】' | ']'
                ) {
                    current.push(n);
                    chars.next();
                    end = ni + n.len_utf8();
                } else {
                    break;
                }
            }
            out.push((std::mem::take(&mut current), current_start, end));
        }
    }

    if !current.trim().is_empty() {
        out.push((current, current_start, text.len()));
    }

    if out.is_empty() {
        out.push((text.to_string(), 0, text.len()));
    }

    out
}

/// 片段之间的拼接符：段落结束换行，句中断句按目标语言决定加不加空格。
pub fn joiner(paragraph: bool, target: &str) -> &'static str {
    if paragraph {
        "\n\n"
    } else if matches!(target, "zh" | "ja" | "ko") {
        ""
    } else {
        " "
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 用 UTF-16 下标切 Rust 字符串，方便断言前端看到的位置。
    fn segment_text_at(text: &str, seg: &Segment) -> String {
        String::from_utf16(
            &text
                .encode_utf16()
                .skip(seg.source_start)
                .take(seg.source_end - seg.source_start)
                .collect::<Vec<_>>(),
        )
        .unwrap()
    }

    #[test]
    fn short_text_is_single_paragraph() {
        let segments = split_segments("Hello world.", 1200);
        assert_eq!(segments.len(), 1);
        assert_eq!(segments[0].text, "Hello world.");
        assert!(segments[0].paragraph);
        assert_eq!(segments[0].source_start, 0);
        assert_eq!(segments[0].source_end, 12);
    }

    #[test]
    fn paragraphs_are_split_and_flagged() {
        let text = "第一段。\n\n第二段。\n\n第三段。";
        let segments = split_segments(text, 1200);
        assert_eq!(segments.len(), 3);
        assert!(segments.iter().all(|s| s.paragraph));
        assert_eq!(segments[1].text, "第二段。");
        for seg in &segments {
            assert_eq!(segment_text_at(text, seg), seg.text);
        }
    }

    #[test]
    fn leading_and_trailing_whitespace_is_excluded_from_range() {
        let text = "   开头有空格。   ";
        let segments = split_segments(text, 1200);
        assert_eq!(segments.len(), 1);
        assert_eq!(segments[0].text, "开头有空格。");
        assert_eq!(segments[0].source_start, 3);
        assert_eq!(segments[0].source_end, 9);
        assert_eq!(segment_text_at(text, &segments[0]), "开头有空格。");
    }

    #[test]
    fn crlf_ranges_point_at_utf16_positions() {
        let text = "第一行\r\n\r\n第二行";
        let segments = split_segments(text, 1200);
        assert_eq!(segments.len(), 2);
        assert_eq!(segments[0].text, "第一行");
        assert_eq!(segments[1].text, "第二行");
        // 第一行 3 个 UTF-16，CRLF+CRLF 各 2 个
        assert_eq!(segments[1].source_start, 7);
        assert_eq!(segments[1].source_end, 10);
        assert_eq!(segment_text_at(text, &segments[1]), "第二行");
    }

    #[test]
    fn duplicate_sentences_keep_their_own_ranges() {
        let text = "重复。\n\n重复。";
        let segments = split_segments(text, 1200);
        assert_eq!(segments.len(), 2);
        assert_eq!(segments[0].source_start, 0);
        assert_eq!(segments[1].source_start, 5);
        assert_eq!(segment_text_at(text, &segments[1]), "重复。");
    }

    #[test]
    fn emoji_is_counted_as_two_utf16_units() {
        let text = "😀 你好";
        let segments = split_segments(text, 1200);
        assert_eq!(segments.len(), 1);
        assert_eq!(segments[0].source_start, 0);
        // 😀 = 2 个 UTF-16，空格 1，你好 2
        assert_eq!(segments[0].source_end, 5);
        assert_eq!(segment_text_at(text, &segments[0]), text);
    }

    #[test]
    fn long_paragraph_is_packed_within_limit() {
        let sentence = "这是一个用来测试分段的句子。";
        let text = sentence.repeat(40);
        let segments = split_segments(&text, 100);
        assert!(segments.len() > 1);
        assert!(segments.iter().all(|s| s.text.chars().count() <= 100));
        // 同一段落内只有最后一片标记为段落结束
        assert!(segments.last().unwrap().paragraph);
        assert!(!segments[0].paragraph);
        for seg in &segments {
            assert_eq!(segment_text_at(&text, seg), seg.text);
        }
    }

    #[test]
    fn english_sentences_split_on_period() {
        let segments = split_segments("One. Two. Three.", 8);
        assert!(segments.len() >= 2);
        assert!(segments.iter().all(|s| s.text.chars().count() <= 8));
    }

    #[test]
    fn joiner_respects_target_language() {
        assert_eq!(joiner(true, "zh"), "\n\n");
        assert_eq!(joiner(false, "zh"), "");
        assert_eq!(joiner(false, "en"), " ");
    }

    #[test]
    fn empty_input_yields_no_segments() {
        assert!(split_segments("   \n\n  ", 1200).is_empty());
    }
}
