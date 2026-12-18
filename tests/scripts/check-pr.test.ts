import { describe, expect, it } from "vitest";
import {
  checkPr,
  checklistStatus,
  dependenciesChanged,
  mergeBlockers,
  parseWaivers,
} from "../../scripts/check-pr.mjs";

// PR の完了判定（ADR・テスト・CHANGELOG・HANDOVER・完了チェック）を機械的に検査する。
// CI の completion-check ジョブと、Claude Code のフック（gh pr create / merge）が同じ関数を使う。

const DONE = "## 完了チェック\n- [x] テストを先に書いた\n- [x] ドキュメントを更新した\n";
const base = { branch: "docs/x", body: DONE, dependenciesChanged: false };

describe("parseWaivers（免除の宣言）", () => {
  it("『項目: 不要 - 理由』の行を読む", () => {
    const waivers = parseWaivers("ADR: 不要 - 既存の規約どおりの実装\nCHANGELOG：不要 - 内部の変更");
    expect(waivers.get("ADR")).toBe("既存の規約どおりの実装");
    expect(waivers.get("CHANGELOG")).toBe("内部の変更");
  });

  it("理由が空なら無効", () => {
    expect(parseWaivers("ADR: 不要").size).toBe(0);
    expect(parseWaivers("ADR: 不要 - ").size).toBe(0);
    expect(parseWaivers("ADR: 不要 -   ").size).toBe(0);
  });

  it("改行をまたいで、次の行を理由と読み違えない", () => {
    expect(parseWaivers("ADR: 不要\n- [x] 次の項目").size).toBe(0);
    expect(parseWaivers("ADR: 不要 -\n理由は次の行").size).toBe(0);
  });

  it("知らない項目や、文中の言及は無視する", () => {
    expect(parseWaivers("FOO: 不要 - 理由").size).toBe(0);
    expect(parseWaivers("この PR は ADR: 不要 - 理由 と書けば免除される").size).toBe(0);
  });
});

describe("checklistStatus（PR 本文の完了チェック）", () => {
  it("見出しが無ければ、セクション無し", () => {
    expect(checklistStatus("- [x] a").hasSection).toBe(false);
  });

  it("見出しの後の箱を数え、未チェックを数える", () => {
    expect(checklistStatus("## 完了チェック\n- [x] a\n- [ ] b\n- [X] c")).toEqual({ hasSection: true, total: 3, unchecked: 1 });
  });

  it("gh pr create --body \"## 完了チェック のように、見出しが行の途中にあっても読む", () => {
    expect(checklistStatus('gh pr create --body "## 完了チェック\n- [x] a')).toEqual({ hasSection: true, total: 1, unchecked: 0 });
  });

  it("見出しより前の箱は数えない", () => {
    expect(checklistStatus("- [ ] 前\n## 完了チェック\n- [x] a")).toEqual({ hasSection: true, total: 1, unchecked: 0 });
  });
});

describe("dependenciesChanged", () => {
  const pkg = (o: object) => JSON.stringify(o);

  it("dependencies が増減・変更されたら true", () => {
    expect(dependenciesChanged(pkg({ dependencies: { a: "1" } }), pkg({ dependencies: { a: "1", b: "1" } }))).toBe(true);
    expect(dependenciesChanged(pkg({ dependencies: { a: "1" } }), pkg({ dependencies: { a: "2" } }))).toBe(true);
  });

  it("devDependencies やスクリプトの変更だけなら false", () => {
    expect(
      dependenciesChanged(
        pkg({ dependencies: { a: "1" }, devDependencies: { x: "1" } }),
        pkg({ dependencies: { a: "1" }, devDependencies: { x: "2", y: "1" }, scripts: { t: "t" } }),
      ),
    ).toBe(false);
  });

  it("元のファイルが無ければ、全て新規として扱う", () => {
    expect(dependenciesChanged(undefined, pkg({ dependencies: { a: "1" } }))).toBe(true);
    expect(dependenciesChanged(undefined, pkg({}))).toBe(false);
  });
});

describe("checkPr", () => {
  it("ドキュメントだけの変更で、完了チェックが済んでいれば、違反なし", () => {
    expect(checkPr({ ...base, changedFiles: ["README.md"] })).toEqual({ violations: [], waived: [] });
  });

  describe("完了チェック", () => {
    it("セクションが無ければ違反", () => {
      const { violations } = checkPr({ ...base, body: "概要だけ", changedFiles: ["README.md"] });
      expect(violations.join()).toContain("完了チェック");
    });

    it("未チェックの箱が残っていれば違反", () => {
      const { violations } = checkPr({ ...base, body: "## 完了チェック\n- [x] a\n- [ ] b", changedFiles: ["README.md"] });
      expect(violations.join()).toContain("未チェック");
    });
  });

  describe("ADR", () => {
    const schema = ["prisma/schema.prisma", "HANDOVER.md"];

    it("後から戻しにくいファイルを変えて、ADR が無ければ違反", () => {
      const { violations } = checkPr({ ...base, changedFiles: schema });
      expect(violations.join()).toContain("ADR");
      expect(violations.join()).toContain("prisma/schema.prisma");
    });

    it.each([
      "prisma/migrations/20261220_x/migration.sql",
      ".github/workflows/ci.yml",
      "src/lib/auth.ts",
      "src/lib/session.ts",
      "next.config.ts",
      ".claude/settings.json",
      ".claude/hooks/block-dangerous-commands.sh",
      "scripts/check-pr.mjs",
    ])("%s の変更は、ADR を求める", (file) => {
      expect(checkPr({ ...base, changedFiles: [file, "HANDOVER.md"] }).violations.join()).toContain("ADR");
    });

    it("dependencies の変更も、ADR を求める", () => {
      const { violations } = checkPr({ ...base, changedFiles: ["package.json", "HANDOVER.md"], dependenciesChanged: true });
      expect(violations.join()).toContain("ADR");
    });

    it("package.json の変更が dependencies 以外なら、ADR は求めない", () => {
      expect(checkPr({ ...base, changedFiles: ["package.json"], dependenciesChanged: false }).violations).toEqual([]);
    });

    it("docs/adr/ に ADR が追加されていれば満たす", () => {
      const files = [...schema, "docs/adr/0004-add-disabled-at.md"];
      expect(checkPr({ ...base, changedFiles: files }).violations).toEqual([]);
    });

    it("README やひな形だけの変更は、ADR とは認めない", () => {
      const files = [...schema, "docs/adr/README.md", "docs/adr/template.md"];
      expect(checkPr({ ...base, changedFiles: files }).violations.join()).toContain("ADR");
    });

    it("理由付きの免除で満たす。使った免除は waived に出る", () => {
      const body = `${DONE}\nADR: 不要 - 列を足すだけの可逆な変更`;
      expect(checkPr({ ...base, body, changedFiles: schema })).toEqual({ violations: [], waived: ["ADR"] });
    });

    it("理由が空の免除では満たさない", () => {
      expect(checkPr({ ...base, body: `${DONE}\nADR: 不要`, changedFiles: schema }).violations.join()).toContain("ADR");
    });
  });

  describe("テスト", () => {
    it("src/lib を変えて tests/ の差分が無ければ違反", () => {
      const { violations } = checkPr({ ...base, branch: "fix/x", changedFiles: ["src/lib/faqs.ts", "CHANGELOG.md"] });
      expect(violations.join()).toContain("テスト");
    });

    it("Server Action（src/app/actions）も対象", () => {
      const { violations } = checkPr({ ...base, branch: "fix/x", changedFiles: ["src/app/actions/faqs.ts", "CHANGELOG.md"] });
      expect(violations.join()).toContain("テスト");
    });

    it("tests/ の差分があれば満たす", () => {
      const files = ["src/lib/faqs.ts", "tests/lib/faqs.test.ts", "CHANGELOG.md"];
      expect(checkPr({ ...base, branch: "fix/x", changedFiles: files }).violations).toEqual([]);
    });

    it("画面のコンポーネントだけの変更では、テストを求めない", () => {
      const files = ["src/app/admin/_components/user-list.tsx", "CHANGELOG.md"];
      expect(checkPr({ ...base, branch: "feature/x", changedFiles: files }).violations).toEqual([]);
    });

    it("免除で満たす", () => {
      const body = `${DONE}\nテスト: 不要 - 型の名前を直しただけ`;
      expect(checkPr({ ...base, body, branch: "fix/x", changedFiles: ["src/lib/faqs.ts", "CHANGELOG.md"] }).waived).toEqual(["テスト"]);
    });
  });

  describe("CHANGELOG", () => {
    it("feature/ か fix/ で src を変えて、CHANGELOG が無ければ違反", () => {
      for (const branch of ["feature/x", "fix/x"]) {
        const { violations } = checkPr({ ...base, branch, changedFiles: ["src/app/admin/page.tsx"] });
        expect(violations.join()).toContain("CHANGELOG");
      }
    });

    it("docs/ test/ chore/ では求めない", () => {
      for (const branch of ["docs/x", "test/x", "chore/x"]) {
        expect(checkPr({ ...base, branch, changedFiles: ["src/app/admin/page.tsx"] }).violations).toEqual([]);
      }
    });

    it("CHANGELOG.md の差分があれば満たす", () => {
      const files = ["src/app/admin/page.tsx", "CHANGELOG.md"];
      expect(checkPr({ ...base, branch: "feature/x", changedFiles: files }).violations).toEqual([]);
    });
  });

  describe("HANDOVER", () => {
    it.each(["prisma/schema.prisma", ".env.example", "docker-compose.yml", ".github/workflows/ci.yml"])(
      "%s を変えて HANDOVER.md が無ければ違反",
      (file) => {
        const body = `${DONE}\nADR: 不要 - テスト用の免除`;
        expect(checkPr({ ...base, body, changedFiles: [file] }).violations.join()).toContain("HANDOVER");
      },
    );

    it("HANDOVER.md の差分があれば満たす。免除でも満たす", () => {
      const body = `${DONE}\nADR: 不要 - a\nHANDOVER: 不要 - 影響なし`;
      expect(checkPr({ ...base, body, changedFiles: ["prisma/schema.prisma"] }).violations).toEqual([]);
    });
  });
});

describe("mergeBlockers（Claude が自分でマージしてよいか）", () => {
  const ok = { branch: "fix/x", files: ["src/lib/search.ts", "tests/lib/search.test.ts"], body: DONE, checksPassed: true };

  it("docs/ test/ fix/ で、CI が成功し、機密パスに触れず、免除も無ければ、妨げなし", () => {
    for (const branch of ["docs/x", "test/x", "fix/x"]) {
      expect(mergeBlockers({ ...ok, branch })).toEqual([]);
    }
  });

  it("feature/ と chore/ は人間がマージする", () => {
    for (const branch of ["feature/x", "chore/x"]) {
      expect(mergeBlockers({ ...ok, branch }).join()).toContain("人間");
    }
  });

  it("CI が成功していなければ妨げ", () => {
    expect(mergeBlockers({ ...ok, checksPassed: false }).join()).toContain("CI");
  });

  it.each(["src/lib/auth.ts", "src/lib/session.ts", "src/lib/portal.ts", "prisma/schema.prisma", "prisma/migrations/x/migration.sql"])(
    "%s を変える PR は、人間がマージする",
    (file) => {
      expect(mergeBlockers({ ...ok, files: [file] }).join()).toContain(file);
    },
  );

  it("免除を使った PR は、人間がマージする", () => {
    expect(mergeBlockers({ ...ok, body: `${DONE}\nCHANGELOG: 不要 - 内部のみ` }).join()).toContain("免除");
  });
});
