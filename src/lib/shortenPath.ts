/**
 * 把路径压成「开头…结尾」的形式，保住盘符和目录名。
 *
 * 直接用 CSS `truncate` 是**截尾**的，于是
 *   `C:\Users\wbai\Desktop\scratch-models`
 * 会显示成 `C:\Users\wbai\Desktop\sc`——恰恰把用户最需要辨认的
 * 目录名切没了。而 `direction: rtl` 那个经典技巧依赖浏览器把反斜杠
 * 当路径分隔符，Windows 路径上它并不认，不同 WebView 版本表现不一。
 *
 * 所以这里自己算，行为可预测：
 *   - 够短就原样返回
 *   - 太长就保留前 `head` 个字符 + `…` + 后 `tail` 个字符
 *     结尾留得比开头多：目录名比盘符更有辨识度
 *
 * 长度按**显示宽度**粗算：中日韩字符算 2，其余算 1。
 * 路径里通常没有中文，但用户名/目录名可能是中文，不区分会明显偏窄。
 */
export function shortenPath(path: string, max = 44): string {
  if (!path) return "";
  const cellWidth = (c: string) => (c.codePointAt(0)! > 0x2e80 ? 2 : 1);
  const width = (s: string) =>
    [...s].reduce((w, c) => w + cellWidth(c), 0);
  if (width(path) <= max) return path;

  const chars = [...path];

  // 结尾留得比开头多：目录名比盘符更有辨识度。
  // 目标宽度按 6:4 分配，然后**按实际显示宽度**从两端往中间收——
  // 不能按字符个数切，否则中文路径（每字占 2 格）会明显超宽。
  const tailBudget = Math.floor(max * 0.6);
  const headBudget = max - tailBudget - 1; // 减去省略号本身

  let headW = 0;
  let headEnd = 0;
  while (headEnd < chars.length && headW + cellWidth(chars[headEnd]) <= headBudget) {
    headW += cellWidth(chars[headEnd]);
    headEnd += 1;
  }

  let tailW = 0;
  let tailStart = chars.length;
  while (
    tailStart > headEnd &&
    tailW + cellWidth(chars[tailStart - 1]) <= tailBudget
  ) {
    tailStart -= 1;
    tailW += cellWidth(chars[tailStart]);
  }

  return `${chars.slice(0, headEnd).join("")}…${chars.slice(tailStart).join("")}`;
}
