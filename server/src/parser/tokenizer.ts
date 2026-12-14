// Declarative Jenkinsfile 词法分析器
export interface Token {
  type: 'ident' | 'string' | 'number' | 'punct';
  value: string;
  line: number;
  col: number;
  start: number;
  end: number;
  quote?: 'single' | 'double' | 'triple-single' | 'triple-double';
  interpolated?: boolean;
}

const PUNCT_CHARS = new Set(['{', '}', '(', ')', '[', ']', ',', ':', '=']);

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const n = source.length;

  const advance = (count: number, text?: string) => {
    if (text) for (const ch of text) if (ch === '\n') line += 1;
    i += count;
  };

  while (i < n) {
    const ch = source[i];
    if (ch === '\n') { line += 1; i += 1; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\r') { i += 1; continue; }
    // 注释
    if (ch === '/' && source[i + 1] === '/') {
      const nl = source.indexOf('\n', i);
      advance(nl === -1 ? n - i : nl - i, nl === -1 ? '' : source.slice(i, nl));
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      advance(stop - i, source.slice(i, stop));
      continue;
    }
    const start = i;
    const startLine = line;
    const startCol = i - (source.lastIndexOf('\n', i - 1) + 1) + 1;
    // 字符串
    if (ch === "'" || ch === '"') {
      const triple = source.slice(i, i + 3) === ch.repeat(3);
      const q = triple ? ch.repeat(3) : ch;
      const quoteKind = triple
        ? (ch === "'" ? 'triple-single' : 'triple-double')
        : (ch === "'" ? 'single' : 'double');
      let j = i + q.length;
      let raw = '';
      while (j < n) {
        if (source[j] === '\\' && j + 1 < n) { raw += source[j] + source[j + 1]; j += 2; continue; }
        if (source.slice(j, j + q.length) === q) break;
        raw += source[j];
        if (source[j] === '\n') line += 1;
        j += 1;
      }
      const end = j + q.length;
      const interpolated = (quoteKind === 'double' || quoteKind === 'triple-double') && /\$\{/.test(raw);
      tokens.push({
        type: 'string', value: raw, line: startLine, col: startCol,
        start, end, quote: quoteKind, interpolated,
      });
      advance(end - i);
      continue;
    }
    // 数字
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < n && /[0-9._]/.test(source[j])) j += 1;
      const raw = source.slice(i, j).replace(/_/g, '');
      tokens.push({ type: 'number', value: raw, line: startLine, col: startCol, start, end: j });
      advance(j - i);
      continue;
    }
    // 标识符（含 $ 开头变量）
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$]/.test(source[j])) j += 1;
      tokens.push({ type: 'ident', value: source.slice(i, j), line: startLine, col: startCol, start, end: j });
      advance(j - i);
      continue;
    }
    // 标点
    if (PUNCT_CHARS.has(ch)) {
      tokens.push({ type: 'punct', value: ch, line: startLine, col: startCol, start, end: i + 1 });
      advance(1);
      continue;
    }
    // 无法识别的字符（如运算符），作为单字符 punct 处理
    tokens.push({ type: 'punct', value: ch, line: startLine, col: startCol, start, end: i + 1 });
    advance(1);
  }
  return tokens;
}
