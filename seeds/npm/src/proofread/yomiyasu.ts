import { spawnSync } from "node:child_process";

const script = ".agents/skills/yomiyasu/scripts/yomiyasu_check.py";

export const hasYomiyasuRecord = (source: string): boolean => {
  const { error, status, stderr } = spawnSync("python3", [script, "verify", "--final", "-"], { encoding: "utf8", input: source, timeout: 30_000 });
  if (error) {
    throw error;
  }
  if (status !== 0 && status !== 1) {
    throw new Error(`.agents/skills/yomiyasu で校正の記録を確認できない。\n${stderr}`);
  }
  return status === 0;
};
