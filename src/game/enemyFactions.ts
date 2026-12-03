import type { BasicEnemyKind } from "./gameAssets";
import type { LevelDefinition } from "./types";

export type EnemyConcept = {
  name: string;
  combatRole: string;
  dmarcParallel: string;
};

export type ChapterEnemyFaction = {
  faction: string;
  visualIdentity: string;
  enemies: Record<BasicEnemyKind, EnemyConcept>;
  boss: {
    name: string;
    encounter: string;
    dmarcTest: string;
  };
};

export const ENEMY_FACTIONS: Record<LevelDefinition["id"], ChapterEnemyFaction> = {
  setup: {
    faction: "Cinderbelt Raiders",
    visualIdentity: "Asymmetric rust-and-copper craft assembled from corroded iron, exposed pipes, mismatched scrap, tow hooks, and cutting tools.",
    enemies: {
      scout: {
        name: "Beacon Tick",
        combatRole: "Fast one-hit scout that probes the open lane.",
        dmarcParallel: "The domain is not connected yet, so the reporting beacon is still dark.",
      },
      wing: {
        name: "Towblade",
        combatRole: "Pincer interceptor that crosses and closes the publish lane.",
        dmarcParallel: "Clear a safe path to add the domain's DMARC TXT record.",
      },
      jammer: {
        name: "Noise Dish",
        combatRole: "Radar craft that disrupts visibility before firing.",
        dmarcParallel: "Without rua reporting, the domain has no aggregate DMARC signal.",
      },
      armored: {
        name: "Bulk Breacher",
        combatRole: "Slow cargo ram with heavy frontal armor.",
        dmarcParallel: "Publishing the first record is the stage's durable, foundational task.",
      },
    },
    boss: {
      name: "DNS Deadlock",
      encounter: "Break the clamps and exposed core that lock the domain out of the DNS lane.",
      dmarcTest: "Publish the DMARC TXT record with p=none and rua to connect starbase.domain and start monitoring.",
    },
  },
  alignment: {
    faction: "Meridian Mimics",
    visualIdentity: "Perfectly mirrored pearl-ceramic hulls with black optical glass, violet identity membranes, and cobalt authentication channels.",
    enemies: {
      scout: {
        name: "Header Mite",
        combatRole: "Tiny decoy that changes its identity light while weaving.",
        dmarcParallel: "A visible From address alone does not prove a source is authorized.",
      },
      wing: {
        name: "Lookalike Talon",
        combatRole: "Mirrored interceptor that attacks in paired formations.",
        dmarcParallel: "Identify every real sender before treating matching-looking traffic as legitimate.",
      },
      jammer: {
        name: "Auth Fogger",
        combatRole: "Emitter craft that masks nearby attack vectors.",
        dmarcParallel: "SPF or DKIM must pass and align with the visible From domain.",
      },
      armored: {
        name: "False-Flag Bastion",
        combatRole: "Heavy duplicate hull that survives until its false identity breaks.",
        dmarcParallel: "A known platform is not aligned until its authenticated domain matches.",
      },
    },
    boss: {
      name: "Mimic Array",
      encounter: "Scan rotating copies, expose the real identity core, and fire only after confirmation.",
      dmarcTest: "Separate authorized sources from spoofed ones and make each source pass aligned SPF, DKIM, or both.",
    },
  },
  enforcement: {
    faction: "Obsidian Legion",
    visualIdentity: "Brutalist basalt fortresses with matte volcanic armor, crimson enamel plates, magma fractures, shields, and battering-ram silhouettes.",
    enemies: {
      scout: {
        name: "Policy Needle",
        combatRole: "Narrow high-speed attacker that slips through gaps.",
        dmarcParallel: "Unauthenticated mail still reaches the domain while policy remains p=none.",
      },
      wing: {
        name: "Quarantine Cutter",
        combatRole: "Aggressive interceptor that slices across safe lanes.",
        dmarcParallel: "Policy changes should follow evidence and sender readiness, not guesswork.",
      },
      jammer: {
        name: "Rule Scrambler",
        combatRole: "Electronic-warfare craft that projects a red policy field.",
        dmarcParallel: "Fix legitimate alignment failures before moving to reject.",
      },
      armored: {
        name: "Reject Ram",
        combatRole: "Armored gate breacher with a frontal policy shield.",
        dmarcParallel: "p=reject is the final gate that asks receivers to reject failing mail.",
      },
    },
    boss: {
      name: "Spoof Dreadnought",
      encounter: "Destroy its generators and gun deck before opening the protected policy core.",
      dmarcTest: "Confirm legitimate sources are aligned, then move the domain from p=none to p=reject.",
    },
  },
  monitoring: {
    faction: "Auric Watchers",
    visualIdentity: "Ancient brass observatory craft with indigo lenses and rotating sensor rings whose signals move from amber unresolved, to blue investigated, to red confirmed hostile.",
    enemies: {
      scout: {
        name: "Echo Seed",
        combatRole: "Three-pronged report fragment that multiplies pressure quickly.",
        dmarcParallel: "New DMARC failures appear continuously and need classification.",
      },
      wing: {
        name: "Batch Stalker",
        combatRole: "Shard-built interceptor that arrives with report batches.",
        dmarcParallel: "Watch aggregate trends instead of treating one message as the whole picture.",
      },
      jammer: {
        name: "Noise Bloom",
        combatRole: "Branching sensor jammer with three pulsing signal nodes.",
        dmarcParallel: "Investigate unknown sources and authentication changes before acting.",
      },
      armored: {
        name: "Archive Leviathan",
        combatRole: "Heavy vault craft protected by concentric memory rings.",
        dmarcParallel: "Long-term reporting history protects deliverability, reputation, and security decisions.",
      },
    },
    boss: {
      name: "Signal Hydra",
      encounter: "Classify separate spoof, vendor, and unknown signal heads before containing the confirmed threat.",
      dmarcTest: "Keep monitoring after enforcement: block confirmed abuse, repair legitimate senders, and investigate unknowns.",
    },
  },
};
