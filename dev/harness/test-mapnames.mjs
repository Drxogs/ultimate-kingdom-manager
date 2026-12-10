import { env } from "./setup.mjs";
const R = "/home/claude/ukm-repo/scripts";
const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
const { preloadData } = await import(`${R}/content/data.js`);
await preloadData();
const { getRealm, updateRealm } = await import(`${R}/realm/state.js`);
const S = await import(`${R}/realm/settlements.js`);

// The harness map has Tatzleford at 1002; add a second town at 1004.
env.hexes["1004"].features = [{ type: "town", name: "Oneville" }];
await updateRealm((r) => {
  r.settlements = [
    { ...S.newSettlement({ name: "Tatzleford", capital: true }), id: "a" }, // found on the map by name, no hex key yet
    { ...S.newSettlement({ name: "Oneville", hexKey: "1004" }), id: "b" }
  ];
});
await S.followMapNames();
ok(String(getRealm().settlements.find((s) => s.id === "a").hexKey) === "1002", "a settlement found on the map by name is tied to its hex");

// The GM renames the town in Kingmaker's hex editor.
env.hexes["1002"].features[0].name = "Funtown";
await S.followMapNames();
await S.adoptMapSettlements();
let realm = getRealm();
ok(realm.settlements.find((s) => s.id === "a").name === "Funtown", "renaming the town in the hex editor renames the settlement");
ok(realm.settlements.length === 2, "and doesn't add the renamed hex as a new settlement");

// The GM renames it in the module: the map's old label doesn't undo it.
await S.renameSettlement("b", "Restov's Rest");
await S.followMapNames();
await S.adoptMapSettlements();
realm = getRealm();
ok(realm.settlements.find((s) => s.id === "b").name === "Restov's Rest" && realm.settlements.length === 2, "a rename made in the module sticks, though the map still says Oneville");

// Then the GM renames it on the map as well: the module follows that.
env.hexes["1004"].features[0].name = "New Stetven";
await S.followMapNames();
ok(getRealm().settlements.find((s) => s.id === "b").name === "New Stetven", "a later rename on the map is followed");
env.hexes["1002"].features[0].name = "Tatzleford";
env.hexes["1004"].features = undefined;
