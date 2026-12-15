// 差分で追加または変更された行の、変更後のファイルでの行番号を返す。
export const addedLines = (diff: string): number[] => {
  const lines: number[] = [];
  for (const match of diff.matchAll(/^@@ -\d+(?:,\d+)? \+(?<start>\d+)(?:,(?<count>\d+))? @@/gmu)) {
    const start = Number(match.groups?.start);
    const count = match.groups?.count === undefined ? 1 : Number(match.groups.count);
    for (let offset = 0; offset < count; offset += 1) {
      lines.push(start + offset);
    }
  }
  return lines;
};
