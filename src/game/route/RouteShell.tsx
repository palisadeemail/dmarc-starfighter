import Link from "next/link";
import { SITE_URL } from "@/lib/site";
import type { PublicScoreCard } from "../socialTypes";
import GameLoader from "./GameLoader";
import styles from "./route.module.css";

const GAME_URL = `${SITE_URL}/games/dmarc-starfighter`;

/**
 * The four chapters, as prose rather than game copy. This is the only place
 * the DMARC lesson is stated for a reader who never presses start - the game
 * itself is a canvas, and `GameLoader` is `ssr: false`, so nothing inside it
 * reaches the server HTML.
 */
const CHAPTERS = [
  {
    name: "Setup",
    lesson:
      "Publish a DMARC record at _dmarc.yourdomain.com with v=DMARC1, p=none and a rua address. That asks receivers for reports without asking them to block anything yet.",
  },
  {
    name: "Alignment",
    lesson:
      "DMARC passes when SPF or DKIM passes and aligns with the domain in the From address a reader actually sees. A third-party sender can authenticate perfectly and still fail DMARC if it is not aligned.",
  },
  {
    name: "Enforcement",
    lesson:
      "Once every authorized sender passes, raise the requested policy from p=none to quarantine and then reject. The policy is a request. Each receiving system makes the final handling decision.",
  },
  {
    name: "Monitoring",
    lesson:
      "Reports keep arriving as senders change. A DMARC failure is a clue, not proof of an attack, so compare each failing source against your authorized sender list before acting.",
  },
] as const;

const FAQ = [
  {
    q: "What is DMARC?",
    a: "DMARC is an email authentication standard that ties SPF and DKIM results to the visible From domain, tells receivers what to do with messages that fail, and sends the domain owner reports about who is sending as them.",
  },
  {
    q: "Is DMARC Star Fighter free?",
    a: "Yes. It runs in your browser with no signup and no download, and there is nothing to install or pay for.",
  },
  {
    q: "Do I need to understand DMARC before playing?",
    a: "No. The game starts from zero and teaches one idea per chapter, in the order you would actually roll DMARC out on a real domain.",
  },
  {
    q: "How long does it take to finish?",
    a: "About ten minutes for all four chapters on a first run, and the campaign carries continues so a lost run does not send you back to the start.",
  },
  {
    q: "Does it teach real DMARC or a simplified version?",
    a: "The record syntax, the tags, and the rollout order are real. What is compressed is time: a real rollout takes weeks of reading reports between each policy change, and the game collapses that into four chapters.",
  },
  {
    q: "Can I use it for security awareness training?",
    a: "Yes. It needs no signup, no download, and no account to hand out, so a team can play it from a link. It teaches the domain owner's side of DMARC rather than how to spot a phishing email.",
  },
] as const;

export default function DmarcSignalShieldRoute({
  // Only /share/<runId> passes this. It boots the client straight onto the
  // world board showing that run, instead of the splash screen.
  sharedCard = null,
}: {
  sharedCard?: PublicScoreCard | null;
}) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "VideoGame",
        "@id": `${GAME_URL}#game`,
        name: "DMARC Star Fighter",
        url: GAME_URL,
        description:
          "A free browser game that teaches DMARC across four chapters: publish a monitoring record, align SPF or DKIM with the From domain, raise the policy to reject, and keep reading reports.",
        genre: ["Educational", "Shooter"],
        gamePlatform: "Web browser",
        applicationCategory: "Game",
        operatingSystem: "Any modern web browser",
        playMode: "SinglePlayer",
        inLanguage: "en-US",
        // The same card the page shares as its og:image, so the structured data
        // and the social preview cannot drift apart.
        image: `${GAME_URL}/opengraph-image.png`,
        publisher: { "@type": "Organization", name: "Palisade", url: SITE_URL },
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      },
      {
        // Scoped to this URL on purpose. The shared FAQSchema component emits a
        // site-wide @id, and two pages claiming one FAQ node is a real defect
        // this repo has already had to fix once.
        "@type": "FAQPage",
        "@id": `${GAME_URL}#faq`,
        url: `${GAME_URL}#faq`,
        inLanguage: "en-US",
        mainEntity: FAQ.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${GAME_URL}#breadcrumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Palisade", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "DMARC Star Fighter", item: GAME_URL },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className={styles.page}>
        {/* The route's other half, above the fold. The world board used to be a
            screen you could only reach by pressing start; /leaderboard is the
            same board as a page. It was linked only from the prose below the
            stage, which is a full viewport away, so from the splash screen the
            board looked like it did not exist. The rail is pinned to the stage
            rather than placed in its grid flow on purpose: `.page` centres the
            cabinet, and the cabinet's height is arithmetic off the viewport, so
            a second row in that grid would squash it. Matches the rail on the
            board page so the pair reads as one place. */}
        <nav className={styles.stageTabs} aria-label="DMARC Star Fighter">
          <span aria-current="page">PLAY</span>
          <Link href="/games/dmarc-starfighter/leaderboard">LEADERBOARD</Link>
        </nav>
        <GameLoader sharedCard={sharedCard} />
        <noscript>
          <section className={styles.fallback}>
            <p>This playable training game needs JavaScript and Canvas 2D.</p>
            <p>The full lesson is written out below the game.</p>
          </section>
        </noscript>
      </div>

      {/*
        Real server-rendered copy, deliberately outside `.page` - that container
        is a clipped full-viewport game stage, so anything inside it is
        invisible. This section is what search and AI engines can actually read
        and cite, and it is the only outbound link path off this route.
      */}
      <section className={styles.about} aria-labelledby="about-the-game">
        <div className={styles.aboutInner}>
        {/* The rail lives on the stage above, not here: one page must not
            carry two navs with the same label and the same two links. This
            section keeps its own link to the board under "Where do I see the
            high scores?", which is the one with real anchor text. */}
        <h1 id="about-the-game">DMARC Star Fighter: a free browser game that teaches DMARC</h1>
        <p className={styles.aboutLede}>
          DMARC Star Fighter is a free browser game that teaches DMARC in four chapters.
          You defend a fictional domain, starbase.domain, by doing the same four things you
          would do on a real one: publish a monitoring record, work out which senders are
          legitimate, raise enforcement, and keep watching the reports.
        </p>
        <p>
          It takes about ten minutes, needs no signup or download, and assumes you know
          nothing about email authentication when you start.
        </p>

        <h2>What does DMARC Star Fighter teach?</h2>
        <ul className={styles.aboutChapters}>
          {CHAPTERS.map((chapter, index) => (
            <li key={chapter.name}>
              <strong>
                Chapter {index + 1}, {chapter.name}
              </strong>
              <span>{chapter.lesson}</span>
            </li>
          ))}
        </ul>

        <h2>Where do I see the high scores?</h2>
        <p>
          Every finished run is ranked on the{" "}
          <Link href="/games/dmarc-starfighter/leaderboard">DMARC Star Fighter leaderboard</Link>,
          all time and for the current UTC day. One row per pilot, best score only, and no account
          needed to appear on it.
        </p>

        <h2 id="faq">Frequently asked questions</h2>
        <dl className={styles.aboutFaq}>
          {FAQ.map((item) => (
            <div key={item.q}>
              <dt>{item.q}</dt>
              <dd>{item.a}</dd>
            </div>
          ))}
        </dl>

        <h2>Do it on your own domain</h2>
        <p>
          The game is a rehearsal. To see where your own domain actually stands, run a
          free <Link href="/tools/email-security-score">email security score</Link>: it
          checks SPF, DKIM, and DMARC together and needs no signup.
        </p>
        <p>
          From there, read{" "}
          <Link href="/learning/what-is-dmarc">what DMARC is and how it works</Link>, build
          your record with the{" "}
          <Link href="/tools/dmarc-generator">DMARC record generator</Link>, and check what
          is already published with the{" "}
          <Link href="/tools/dmarc">DMARC record checker</Link>.
        </p>
        </div>
      </section>
    </>
  );
}
