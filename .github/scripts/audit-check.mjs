// npm audit mit Ausnahmeliste (.github/audit-allowlist.json): Der Job scheitert bei jeder
// Meldung ab „high“, die nicht auf der Liste steht oder deren Ausnahme abgelaufen ist.
// Aufruf im Ordner app/: node ../.github/scripts/audit-check.mjs
// Ohne Abhängigkeiten, damit die Prüfung selbst nichts Neues mitbringt. Im Zweifel streng:
// Alles Unerwartete (Format, Schwere, Liste) lässt den Job scheitern.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** Schweregrade, die nur als Hinweis erscheinen; alle anderen lassen den Job scheitern. */
const HARMLESS = new Set(["info", "low", "moderate"]);

function fail(message) {
  console.error(message);
  process.exit(1);
}

// Ausnahmeliste: je Eintrag Advisory-ID, Paket, Begründung und Ablaufdatum (JJJJ-MM-TT).
const allowlist = JSON.parse(
  readFileSync(new URL("../audit-allowlist.json", import.meta.url), "utf8"),
);
if (!Array.isArray(allowlist))
  fail("audit-allowlist.json muss eine Liste sein.");
for (const e of allowlist) {
  if (
    typeof e?.id !== "string" ||
    typeof e.package !== "string" ||
    typeof e.reason !== "string" ||
    e.reason.trim() === "" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(String(e.until))
  ) {
    fail(
      `Ungültiger Eintrag in audit-allowlist.json (id, package, reason, until JJJJ-MM-TT nötig): ${JSON.stringify(e)}`,
    );
  }
}
const today = new Date().toISOString().slice(0, 10);

let output;
try {
  // Fester Befehlstext ohne Eingaben von außen; als Shell-Befehl, damit es auch unter Windows
  // (npm.cmd) läuft.
  output = execSync("npm audit --omit=dev --json", {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
} catch (error) {
  // npm audit endet mit Code 1, sobald es etwas findet – die Ausgabe ist trotzdem gültig.
  output = error.stdout;
}
const report = JSON.parse(output);

// Nur ein vollständiger Bericht im erwarteten Format zählt – sonst nicht stillschweigend grün.
const counts = report?.metadata?.vulnerabilities;
if (
  report.error ||
  report.auditReportVersion !== 2 ||
  typeof report.vulnerabilities !== "object" ||
  report.vulnerabilities === null ||
  typeof counts !== "object" ||
  counts === null
) {
  fail(
    `npm audit lieferte keinen gültigen Bericht: ${JSON.stringify(report.error ?? report).slice(0, 500)}`,
  );
}

// Eigentliche Meldungen (nicht „hängt ab von …“), je Advisory und Paket einmal.
const advisories = new Map();
for (const [pkg, vuln] of Object.entries(report.vulnerabilities)) {
  for (const via of vuln.via ?? []) {
    if (typeof via !== "object" || via === null) continue;
    const id =
      String(via.url ?? "")
        .split("/")
        .pop() || String(via.source);
    const name = typeof via.name === "string" ? via.name : pkg;
    const key = `${id} ${name}`;
    if (!advisories.has(key)) {
      advisories.set(key, {
        id,
        pkg: name,
        severity: via.severity,
        title: via.title,
        url: via.url,
      });
    }
  }
}

// Zählt npm Meldungen ab „high“, die oben nicht erkannt wurden (Format geändert), scheitern.
const severe = (counts.high ?? 0) + (counts.critical ?? 0);
const found = [...advisories.values()].filter((a) => !HARMLESS.has(a.severity));
if (severe > 0 && found.length === 0) {
  fail(
    `npm audit meldet ${severe} Treffer ab „high“, die Meldungen dazu wurden aber nicht erkannt – Format prüfen.`,
  );
}

const failures = [];
for (const a of advisories.values()) {
  const entry = allowlist.find((e) => e.id === a.id && e.package === a.pkg);
  if (entry && entry.until >= today) {
    console.log(
      `Ausnahme bis ${entry.until}: ${a.id} (${a.pkg}, ${a.severity}) – ${a.title}`,
    );
  } else if (!HARMLESS.has(a.severity)) {
    const why = entry
      ? `Ausnahme am ${entry.until} abgelaufen`
      : "nicht auf der Ausnahmeliste";
    failures.push(
      `${a.id} (${a.pkg}, ${a.severity}) – ${a.title} – ${why} – ${a.url}`,
    );
  } else {
    console.log(`Hinweis (${a.severity}): ${a.id} (${a.pkg}) – ${a.title}`);
  }
}
for (const e of allowlist) {
  const used = [...advisories.values()].some(
    (a) => a.id === e.id && a.pkg === e.package,
  );
  if (!used) {
    console.log(
      `Ausnahme ${e.id} (${e.package}) wird nicht mehr gebraucht – aus der Liste entfernen.`,
    );
  }
}

if (failures.length > 0) {
  console.error(`\n${failures.length} Meldung(en) ab „high“:`);
  for (const f of failures) console.error(`- ${f}`);
  process.exit(1);
}
console.log("\nnpm audit: keine offenen Meldungen ab „high“.");
