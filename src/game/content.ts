import type { DialogueLine, LevelDefinition, ScriptLine, SpeakerId } from "./types";

export const SPEAKERS: Record<
  SpeakerId,
  { name: string; role: string; portrait: string }
> = {
  mason: {
    name: "Mason \u201cRanger\u201d Cole",
    role: "DMARC Agent",
    portrait: `${import.meta.env.BASE_URL}games/dmarc-starfighter/mason-ranger-cole-helmet-snes-v1.png`,
  },
  casey: {
    name: "Casey Monroe",
    role: "Lumen Domain Analyst",
    portrait: `${import.meta.env.BASE_URL}games/dmarc-starfighter/casey-monroe-alien-helmet-snes-v1.png`,
  },
  eddie: {
    name: "Eddie Park",
    role: "Brineback Mail Engineer",
    portrait: `${import.meta.env.BASE_URL}games/dmarc-starfighter/eddie-park-alien-helmet-snes-v1.png`,
  },
  tess: {
    name: "Tess Morgan",
    role: "Domain Steward",
    portrait: `${import.meta.env.BASE_URL}games/dmarc-starfighter/tess-morgan-avatar-snes-v1.png`,
  },
  rae: {
    name: "Rachel \u201cRae\u201d Parker",
    role: "Cometkin Lifecycle Lead",
    portrait: `${import.meta.env.BASE_URL}games/dmarc-starfighter/rae-parker-alien-helmet-snes-v1.png`,
  },
  owen: {
    name: "Owen Voss",
    role: "Risk Officer",
    portrait: `${import.meta.env.BASE_URL}games/dmarc-starfighter/owen-voss-avatar-snes-v1.png`,
  },
  mia: {
    name: "Mia Parker",
    role: "Pelagian Integrations Engineer",
    portrait: `${import.meta.env.BASE_URL}games/dmarc-starfighter/mia-parker-alien-helmet-snes-v1.png`,
  },
};

function scriptLine(
  speaker: SpeakerId,
  id: string,
  tag: string,
  text: string,
): ScriptLine {
  return { id, speaker, tag, text, ...SPEAKERS[speaker] };
}

function combatLine(
  speaker: SpeakerId,
  id: string,
  at: number,
  tag: string,
  text: string,
): DialogueLine {
  return { ...scriptLine(speaker, id, tag, text), at };
}

export const LEVELS: LevelDefinition[] = [
  {
    id: "setup",
    chapter: 1,
    title: "Setup",
    location: "Cinderbelt Shipyard",
    verb: "START MONITORING",
    briefing:
      "Start monitoring starbase.domain by publishing a DMARC TXT record with v=DMARC1, p=none and rua.",
    objective: "Publish the DMARC record and start monitoring starbase.domain",
    dashboardObjective: "START DMARC MONITORING",
    waveObjectives: [
      "LEARN FLIGHT AND FIRE",
      "SECURE CONNECTION CORES",
      "THROW A BOMB TO CLEAR THE LANE",
    ],
    lessonTags: ["MOVE + FIRE", "BOMB → SPLASH", "DNS TXT → MONITORING"],
    bossName: "DNS Deadlock",
    bossHp: 50,
    theme: {
      sky: "#071422",
      panel: "#26384a",
      accent: "#3897f1",
      hazard: "#ff5b55",
    },
    backdrop: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/setup/cinderbelt-shipyard-background-v13.png`,
    story: {
      flight: [
        scriptLine("tess", "setup-flight-tess", "INCOMING CALL", "Starbase.domain is under siege. Fight through the blockade, publish the DMARC record, and bring monitoring online."),
        scriptLine("mason", "setup-flight-mason", "COCKPIT", "I’ll break the blockade. Once the reports arrive, we’ll map every sending source and separate trusted allies from unknown contacts."),
      ],
      uad: [
        scriptLine("tess", "setup-uad-tess", "DMARC RULE", "Publish at _dmarc.starbase.domain with v=DMARC1, p=none and rua. That requests reports without asking receivers to block failures."),
        scriptLine("mason", "setup-uad-mason", "MISSION PLAN", "Monitoring first. Enforcement comes later."),
      ],
      launch: scriptLine("mason", "setup-launch", "TACTICAL", "Clear the DNS lane so we can publish the reporting request."),
    },
    dialogues: [
      combatLine("mason", "setup-1", 5, "TACTICAL", "Red contact is hostile. Scan yellow before firing."),
      combatLine("tess", "setup-1b", 12, "REPORT PATH", "Aggregate reports will land at the rua address we publish. That inbox is our radar."),
      combatLine("tess", "setup-2", 17, "CONNECTION", "Beacon path open. Blue cores mark the DNS route."),
      combatLine("tess", "setup-3", 26, "FRIENDLY", "Known sender on the legitimate route. Keep that green courier flying."),
      combatLine("mason", "setup-3b", 31, "HOLDING", "Blockade thinning. Keep the lane clear until the reporting dish is in range."),
      combatLine("tess", "setup-4", 48, "BOSS ALERT", "DNS Deadlock has the reporting dish locked. Break its clamps."),
      combatLine("mason", "setup-5", 56, "FINAL PASS", "One more pass and the DMARC reporting request is published."),
    ],
  },
  {
    id: "alignment",
    chapter: 2,
    title: "Alignment",
    location: "Meridian Relay",
    verb: "VERIFY FRIENDLY SENDERS",
    briefing:
      "starbase.domain is published and reporting. The reports named MailBridge, a third-party app that sends mail for us. Confirm it is approved, then align its SPF or DKIM with starbase.domain.",
    objective: "Verify MailBridge and align its authentication with starbase.domain",
    dashboardObjective: "VERIFY AND ALIGN SENDERS",
    waveObjectives: [
      "INTERCEPT RED AMBUSHERS",
      "FLY CLOSE AND SCAN SOURCES",
      "ESCORT KNOWN SENDERS",
    ],
    lessonTags: ["YELLOW → SCAN", "GREEN → ESCORT", "RED → FIRE"],
    bossName: "Mimic Array",
    bossHp: 68,
    theme: {
      sky: "#0a1220",
      panel: "#2c3545",
      accent: "#76aef5",
      hazard: "#ff5b55",
    },
    backdrop: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/alignment/meridian-relay-background-v13.png`,
    story: {
      flight: [
        scriptLine("rae", "alignment-flight-rae", "INCOMING CALL", "Our record is live on starbase.domain and the reports are arriving. One of them names MailBridge, a third-party app we pay to send mail for us."),
        scriptLine("mason", "alignment-flight-mason", "COCKPIT", "So it is a friendly ship flying our colours. It is approved, but its authentication does not align with our From domain. We verify it, then repair its route."),
      ],
      uad: [
        scriptLine("rae", "alignment-uad-rae", "DMARC RULE", "DMARC passes when either SPF or DKIM passes and aligns with the domain users see in the From address."),
        scriptLine("mason", "alignment-uad-mason", "MISSION PLAN", "A known sender can still fail. Verify it, then repair the aligned path."),
      ],
      launch: scriptLine("mason", "alignment-launch", "TACTICAL", "Fly close to yellow contacts to scan them. Escort green. Fire only on red."),
    },
    dialogues: [
      combatLine("rae", "alignment-1", 5, "REPORT READ", "SPF passed for another domain, so it is not aligned. DMARC still fails."),
      combatLine("rae", "alignment-1b", 12, "DKIM PATH", "DKIM survives forwarding better than SPF. Aligned DKIM is the sturdier repair."),
      combatLine("rae", "alignment-2", 19, "KNOWN SENDER", "MailBridge is approved, but its authentication path needs repair."),
      combatLine("mason", "alignment-3", 33, "ESCORT", "Protect the green convoy while we isolate the mimic."),
      combatLine("mason", "alignment-3b", 40, "PINCER WATCH", "Mimic wings are flanking the convoy. Hold the line on both sides."),
      combatLine("rae", "alignment-4", 58, "BOSS ALERT", "That mimic is confirmed hostile. Clear the lane."),
      combatLine("rae", "alignment-5", 70, "DMARC RULE", "Either aligned SPF or aligned DKIM can pass DMARC."),
    ],
  },
  {
    id: "enforcement",
    chapter: 3,
    title: "Enforcement",
    location: "Obsidian Citadel",
    verb: "RAISE THE GATE",
    briefing:
      "Confirm that authorized senders pass DMARC, then raise the requested policy carefully.",
    objective: "Confirm authorized senders pass, then raise the policy carefully",
    dashboardObjective: "RAISE DMARC ENFORCEMENT",
    waveObjectives: [
      "BREAK HOSTILE ARMOR",
      "PROTECT ALIGNED TRAFFIC",
      "RAIL OR BOMB THE SPOOF BARRIER",
    ],
    lessonTags: ["ARMOR → BREAK", "RAIL → 2 PLATES", "BOMB → STRIP ALL"],
    bossName: "Spoof Dreadnought",
    bossHp: 110,
    theme: {
      sky: "#1a0c17",
      panel: "#3a2a38",
      accent: "#ffb43c",
      hazard: "#ff554f",
    },
    backdrop: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/enforcement/obsidian-citadel-background-v13.png`,
    story: {
      flight: [
        scriptLine("owen", "enforcement-flight-owen", "INCOMING CALL", "Every authorized sender passes DMARC. The domain is ready for a careful policy rollout."),
        scriptLine("mason", "enforcement-flight-mason", "COCKPIT", "Good mail is clear. Raise the gate carefully."),
      ],
      uad: [
        scriptLine("owen", "enforcement-uad-owen", "SAFE ROLLOUT", "A cautious rollout reviews reports as policy moves from p=none toward quarantine and reject."),
        scriptLine("mason", "enforcement-uad-mason", "POLICY CHECK", "The policy is a request. Each receiving system makes the final handling decision."),
      ],
      launch: scriptLine("mason", "enforcement-launch", "TACTICAL", "Rail fire breaks hostile armor. A bomb overloads the dreadnought’s spoof barrier."),
    },
    dialogues: [
      combatLine("owen", "enforcement-1", 5, "READINESS", "Authorized senders are green. Legitimate mail is ready."),
      combatLine("owen", "enforcement-1b", 12, "QUARANTINE", "p=quarantine asks receivers to route failures to spam review. The careful step."),
      combatLine("owen", "enforcement-2", 19, "SAFE ROLLOUT", "Review reports after each policy increase."),
      combatLine("mason", "enforcement-3", 33, "TACTICAL", "Rail strips two armor plates. A signal bomb strips every plate in its blast."),
      combatLine("owen", "enforcement-3b", 40, "STAGED ROLLOUT", "Raise the policy one step at a time and hold while the reports stay clean."),
      combatLine("owen", "enforcement-4", 58, "BOSS ALERT", "Readiness confirmed. Break the spoof barrier, then take the open firing lane."),
      combatLine("mason", "enforcement-5", 70, "POLICY", "We request reject; receivers make the final call."),
    ],
  },
  {
    id: "monitoring",
    chapter: 4,
    title: "Monitoring",
    location: "Auric Observatory",
    verb: "KEEP WATCHING",
    briefing:
      "Sort three report tracks: contain confirmed spoofing, repair a known vendor, and investigate an unknown failure.",
    objective: "Contain confirmed abuse, repair known senders, and investigate unknown failures",
    dashboardObjective: "MONITOR AND INVESTIGATE",
    waveObjectives: [
      "ALIGN UNDER CONTACTS TO CLASSIFY",
      "REPAIR KNOWN VENDOR",
      "INVESTIGATE UNKNOWN FAILURE",
    ],
    lessonTags: ["ALIGN → SCAN", "CLASSIFY → ACT", "HANDLE MIXED SIGNALS"],
    bossName: "Signal Hydra",
    bossHp: 132,
    theme: {
      sky: "#071524",
      panel: "#1e3a54",
      accent: "#68a9f4",
      hazard: "#ff5b55",
    },
    backdrop: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/monitoring/auric-observatory-background-v13.png`,
    story: {
      flight: [
        scriptLine("mia", "monitoring-flight-mia", "INCOMING CALL", "One confirmed spoof, one broken vendor route, and one unknown DMARC failure."),
        scriptLine("mason", "monitoring-flight-mason", "COCKPIT", "Three signals, three actions: contain, repair, investigate."),
      ],
      uad: [
        scriptLine("mia", "monitoring-uad-mia", "DMARC RULE", "A DMARC failure is a clue, not proof of an attack. Compare reports with the authorized sender list."),
        scriptLine("mason", "monitoring-uad-mason", "REPORT WATCH", "Reports arrive in batches, and not every receiver sends them. Keep checking."),
      ],
      launch: scriptLine("mason", "monitoring-launch", "TACTICAL", "Align beneath unresolved contacts to classify them, then act on the result."),
    },
    dialogues: [
      combatLine("mason", "monitoring-1", 5, "MONITORING", "Three Hydra signals. Identify each before acting."),
      combatLine("mia", "monitoring-1b", 12, "SIGNAL SORT", "Each source in the reports is a lead. The sender list sorts friend from foe."),
      combatLine("mia", "monitoring-2", 19, "CONFIRMED SPOOF", "Confirmed spoof: separate evidence says contain it."),
      combatLine("mia", "monitoring-3", 33, "KNOWN VENDOR", "Known vendor, changed system: repair alignment and hold fire."),
      combatLine("mason", "monitoring-3b", 40, "TRIAGE", "Contain, repair, investigate. Never fire on an unclassified signal."),
      combatLine("mia", "monitoring-4", 58, "UNKNOWN FAILURE", "Unknown DMARC failure: gather evidence before acting."),
      combatLine("mason", "monitoring-5", 70, "WATCH CONTINUES", "Hydra down. DMARC watch stays active as new report batches arrive."),
    ],
  },
];
