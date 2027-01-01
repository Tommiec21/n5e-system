/**
 * Writes assets/ai/catalog.json: every shipped jutsu, feature, stance and weapon plus the core actions,
 * with what the Adversary AI can do with it. "manual" means the GM judges it.
 * Usage: node tools/content/build-ai-catalog.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { effectiveActivities } from "../../module/rules/activity-parse.mjs";
import { optionFrom } from "../../module/rules/adversary-ai/options.mjs";
import { areaOf } from "../../module/rules/area.mjs";
import { coreActions } from "../../module/config/combat.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name))
  : e.name.endsWith(".json") ? [path.join(dir, e.name)] : []);

function useOf(item) {
  const s = item.system ?? {};
  if ( item.type === "weapon" ) return "damage";
  if ( item.type === "stance" ) return "manual";
  if ( item.type !== "jutsu" && !["action", "bonus"].includes(s.activation?.type) ) return "manual";
  const option = optionFrom({ activities: effectiveActivities(item), range: s.target?.range ?? {},
    area: areaOf(s, { rank: s.rank }), numbers: { attack: 0, dc: 10 }, resolve: f => String(f ?? "").replace(/@[\w.]+/g, "1") });
  return option?.kind ?? "manual";
}

const abilities = {};
for ( const file of files(path.join(ROOT, "packs/_source")).sort() ) {
  const item = JSON.parse(fs.readFileSync(file, "utf8"));
  if ( !["jutsu", "feat", "stance", "weapon"].includes(item.type) ) continue;
  const id = item.system?.identifier;
  if ( !id ) continue;
  const use = useOf({ ...item, flags: item.flags ?? {} });
  // Shared identifiers: a usable entry wins over a text-only one.
  if ( !abilities[id] || abilities[id].use === "manual" ) abilities[id] = { name: item.name, type: item.type, use };
}
for ( const [id, action] of Object.entries(coreActions) ) abilities[`core-${id}`] = { name: action.label ?? id, type: "action", use: "manual" };

const sorted = Object.fromEntries(Object.entries(abilities).sort(([a], [b]) => a.localeCompare(b)));
fs.mkdirSync(path.join(ROOT, "assets/ai"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "assets/ai/catalog.json"), `${JSON.stringify({ abilities: sorted }, null, 1)}\n`);
const count = {};
for ( const a of Object.values(sorted) ) count[a.use] = (count[a.use] ?? 0) + 1;
console.log(Object.keys(sorted).length, JSON.stringify(count));
