// Builds a neutral, editable public-comment draft for a local hearing. Arounded
// is a transparency tool and takes no position: the resident chooses their own
// stance, and the "concerns" are framed as considerations/questions to make
// their own, not canned arguments. Officials weight specific, local, firsthand
// comments most, so the scaffold nudges toward that.

export type Stance = "support" | "oppose" | "defer" | "questions" | "undecided";

export const STANCES: { id: Stance; label: string }[] = [
  { id: "undecided", label: "I have input" },
  { id: "support", label: "I support it" },
  { id: "oppose", label: "I oppose it" },
  { id: "defer", label: "I want it deferred" },
  { id: "questions", label: "I have questions" },
];

// Neutral angles residents commonly raise about data-center and land-use items.
// Each is phrased as a prompt to make specific — not a pre-written claim.
export const CONCERNS: { id: string; label: string; prompt: string }[] = [
  { id: "traffic", label: "Traffic & roads", prompt: "the effect on traffic and road capacity near " },
  { id: "power", label: "Power grid & rates", prompt: "the demand on the electric grid and any effect on residents' rates or reliability" },
  { id: "water", label: "Water use", prompt: "how much water the facility would use and where it would come from" },
  { id: "noise", label: "Noise & light", prompt: "noise from cooling or backup generators, and nighttime light" },
  { id: "air", label: "Air & environment", prompt: "backup-generator emissions and effects on air quality and nearby land" },
  { id: "setbacks", label: "Buffers & setbacks", prompt: "distance, screening, and buffers between the site and homes, schools, or parks" },
  { id: "community", label: "Community & property", prompt: "the effect on the surrounding neighborhood and nearby property" },
  { id: "process", label: "Process & transparency", prompt: "whether the public has had enough information and time to weigh in" },
];

type Opts = {
  title: string;
  jurisdictionName?: string | null;
  state?: string | null;
  eventType?: string | null;
  dateLabel?: string | null; // human date of the hearing/deadline, already formatted
  stance: Stance;
  concerns: string[]; // concern ids
  name?: string;
  where?: string; // their street / neighborhood / town
  custom?: string; // free text to weave in
};

function addressee(jurisdictionName?: string | null): string {
  const n = (jurisdictionName || "").trim();
  if (!n) return "To the members of the board:";
  // Counties decide these via a Board of Supervisors; cities/towns via Council.
  if (/county/i.test(n)) return `To the ${n} Board of Supervisors:`;
  if (/city|town/i.test(n)) return `To the ${n} Council:`;
  return `To the ${n} board:`;
}

function stanceLine(stance: Stance, title: string): string {
  switch (stance) {
    case "support":
      return `I am writing in support of ${title}.`;
    case "oppose":
      return `I am writing in opposition to ${title}.`;
    case "defer":
      return `I am writing to ask that you defer a decision on ${title} until the concerns below are addressed.`;
    case "questions":
      return `I am writing with questions about ${title} that I believe should be answered on the record before any vote.`;
    default:
      return `I am writing about ${title} to share input as a resident.`;
  }
}

function ask(stance: Stance): string {
  switch (stance) {
    case "support":
      return "I ask that you approve this application.";
    case "oppose":
      return "I ask that you deny this application.";
    case "defer":
      return "I ask that you defer this decision until these points are resolved.";
    case "questions":
      return "I ask that these questions be answered on the record before any vote.";
    default:
      return "I ask that you weigh these considerations carefully and make sure the public has full information before voting.";
  }
}

export function buildComment(o: Opts): string {
  const title = o.title?.trim() || "this application";
  const lines: string[] = [];

  lines.push(addressee(o.jurisdictionName));
  lines.push("");

  const re = `Re: ${title}${o.dateLabel ? ` — ${o.dateLabel}` : ""}`;
  lines.push(re);
  lines.push("");

  const intro = o.name
    ? `My name is ${o.name}${o.where ? `, and I live ${o.where}` : ""}.`
    : o.where
      ? `I live ${o.where}.`
      : "I am a resident of the area.";
  lines.push(`${intro} ${stanceLine(o.stance, title)}`);
  lines.push("");

  const picked = CONCERNS.filter((c) => o.concerns.includes(c.id));
  if (picked.length) {
    lines.push("Specifically, I would like the board to consider:");
    for (const c of picked) {
      const tail = c.id === "traffic" ? "[the specific road or intersection near you]" : "";
      lines.push(`\u2022 ${c.prompt}${tail}.`);
    }
    lines.push("");
  }

  if (o.custom?.trim()) {
    lines.push(o.custom.trim());
    lines.push("");
  }

  lines.push(ask(o.stance));
  lines.push("Thank you for considering public input on this matter.");
  lines.push("");
  lines.push("Sincerely,");
  lines.push(o.name || "[Your name]");
  if (o.where) lines.push(o.where);

  return lines.join("\n");
}

export function emailSubject(title: string, jurisdictionName?: string | null): string {
  const j = jurisdictionName ? ` — ${jurisdictionName}` : "";
  return `Public comment: ${title}${j}`.slice(0, 160);
}
