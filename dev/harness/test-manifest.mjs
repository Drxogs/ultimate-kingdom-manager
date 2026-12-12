const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const fs = await import("node:fs");
const m = JSON.parse(fs.readFileSync("/home/claude/ukm-repo/module.json", "utf8"));
const tag = m.id.endsWith("-next") ? `next-v${m.version}` : `v${m.version}`;
ok(m.download?.includes(`/download/${tag}/module.zip`), `download link points at this version's zip (${tag})`);
ok(m.manifest?.includes(m.id.endsWith("-next") ? "/download/next-latest/module.json" : "/latest/download/module.json"), "manifest link is the rolling one");
