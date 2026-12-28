// Pass physical lines in order. A fence inside a comment (or a comment inside
// a fence) is literal. Inline code closes with a backtick run of the same length.
export function createMarkdownLineReader({ keepInlineCode = false } = {}) {
  let fence;
  let inComment = false;
  // Consume escapes before looking for an opening delimiter. Inside a code
  // span a backslash is literal. An unmatched run stays together.
  const token = /\\[\\`<]|<!--|(`+)(?!`).*?(?<!`)\1(?!`)|`+/gu;

  return (line) => {
    if (!inComment) {
      const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
      if (fence) {
        if (marker?.startsWith(fence) && line.trim() === marker) fence = null;
        return "";
      }
      // A backtick fence cannot have backticks in its info string. A line
      // starting with a complete inline span still has visible text after it.
      if (marker && (marker[0] === "~" || !line.trimStart().slice(marker.length).includes("`"))) {
        fence = marker;
        return "";
      }
      if (/^(?: {4}|\t)/u.test(line)) return "";
    }

    let text = "";
    let offset = 0;
    while (offset < line.length) {
      if (inComment) {
        const close = line.indexOf("-->", offset);
        if (close === -1) return text;
        inComment = false;
        offset = close + 3;
        continue;
      }

      token.lastIndex = offset;
      const match = token.exec(line);
      if (!match) return text + line.slice(offset);
      text += line.slice(offset, match.index);
      inComment = match[0] === "<!--";
      text += !inComment && keepInlineCode ? match[0] : " ";
      offset = token.lastIndex;
    }
    return text;
  };
}
