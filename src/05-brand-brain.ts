import "dotenv/config";
import { z } from "zod";
import { MORROW_MODELS, MorrowAIClient } from "./client/morrow-ai.js";

// ============================================================================
// STAGE 2, LESSON 1: BRAND BRAIN & VOICE CONDITIONING
// ============================================================================
// Why did `04-x-post-optimizer.ts` invent claims ("shipping production code")
// and hype lines ("Sleep on it at your own risk")?
// Because without a Brand Brain, an LLM fills the style vacuum with generic
// training-data tropes.
//
// In this lab, we build Morrow's Brand Brain engine using 3 pillars:
//   1. Tone & Mechanics (Explicit personality + formatting habits)
//   2. Negative Constraints & Factual Guardrails (What NEVER to say or invent)
//   3. Few-Shot Voice Samples (Real posts that demonstrate cadence better than adjectives)
//
// We also use Tiered Model Routing:
//   - Primary:  gemini-4-hydrogen (Paid frontier model for subtle voice matching)
//   - Fallback: gemini-3.5-flash-lite (Fast, resilient backup never discarded)
// ============================================================================

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  throw new Error("Missing GEMINI_API_KEY in .env");
}

const morrow = new MorrowAIClient({
  apiKey,
  defaultModel: MORROW_MODELS.frontier, // "gemini-4-hydrogen"
  fallbackModel: MORROW_MODELS.fast,    // "gemini-3.5-flash-lite"
  maxRetries: 3,
  baseRetryDelayMs: 1500,
});

// ----------------------------------------------------------------------------
// 1. THE BRAND BRAIN DATA MODEL (What Morrow stores per creator)
// ----------------------------------------------------------------------------
export interface BrandBrainProfile {
  profileName: string;
  creatorIdentity: string;
  toneTraits: string[];
  formattingRules: string[];
  bannedPhrases: string[];
  factualGuardrail: string;
  fewShotSamples: string[];
}

const zaphAuthenticBuilderVoice: BrandBrainProfile = {
  profileName: "Authentic Curious Builder (Voice A)",
  creatorIdentity: "Indie builder designing and shipping products with AI tools (Stitch, Codex) while learning out loud.",
  toneTraits: [
    "Genuinely curious, conversational, and humble — asks real questions rather than lecturing",
    "Balanced and non-combative (explicitly acknowledges the popular tool isn't bad)",
    "Sounds like a real human developer texting a smart friend, never like a marketing agency",
  ],
  formattingRules: [
    "Casual rhythm with clean short paragraphs for mobile readability",
    "Natural casing (no forced corporate polish); occasional subtle emoji like 🤔 only if it fits the original mood",
    "Zero hashtag spam",
  ],
  bannedPhrases: [
    "Sleep on it at your own risk",
    "Plot twist:",
    "hype cycles",
    "game-changer",
    "delve",
    "Let's unpack",
    "Am I missing something?",
  ],
  factualGuardrail:
    "STRICT: Do NOT invent experiences, metrics, or claims the author did not write in the raw draft (for example, do not claim they are 'shipping production code' or invent percentages like '99%' if not stated).",
  fewShotSamples: [
    "just finished sketching the screens for a little project i'm building — morrow. not figma this time, trying out stitch. curious how far it takes me before i wire it up in codex.",
    "everyone keeps recommending tool A for UI work and honestly it makes sense, it's great. i just wonder why tool B barely gets brought up in the same conversations 🤔",
  ],
};

const crispEssayistVoice: BrandBrainProfile = {
  profileName: "Crisp Technical Essayist (Voice B)",
  creatorIdentity: "Observant software architect who writes sharp, stripped-down observations on industry consensus.",
  toneTraits: [
    "Calm, observant, analytical, and concise",
    "Zero hype, zero emojis, zero rhetorical fluff",
  ],
  formattingRules: [
    "2 to 3 crisp sentences maximum",
    "Clean standard punctuation, no hashtags, no emojis",
  ],
  bannedPhrases: [
    "Honest question:",
    "Sleep on it",
    "Plot twist",
    "obsessed",
  ],
  factualGuardrail:
    "STRICT: Stick strictly to the concepts present in the raw draft (Claude, motion graphics, web design, Codex). Never fabricate personal stories or statistics.",
  fewShotSamples: [
    "Default tools win mindshare long before they win every benchmark. Most of the timeline reaches for the same agent out of habit, even when alternatives handle half the workflow just as well.",
  ],
};

// ----------------------------------------------------------------------------
// 2. THE PROMPT COMPILER (Converts Brand Brain JSON -> System Instruction)
// ----------------------------------------------------------------------------
function compileBrandBrainSystemPrompt(profile: BrandBrainProfile): string {
  return `
You are ghostwriting inside Morrow Studio for a specific creator. Your #1 job is VOICE FIDELITY—the output must sound unmistakably like this creator, NOT like generic AI social media copy.

CREATOR IDENTITY:
${profile.creatorIdentity}

TONE TRAITS:
${profile.toneTraits.map((t) => `- ${t}`).join("\n")}

FORMATTING RULES:
${profile.formattingRules.map((r) => `- ${r}`).join("\n")}

NEGATIVE CONSTRAINTS (NEVER USE THESE CLICHES OR PHRASES):
${profile.bannedPhrases.map((b) => `- "${b}"`).join("\n")}

FACTUAL GUARDRAIL:
${profile.factualGuardrail}

GOLD-STANDARD VOICE SAMPLES (Match this rhythm, word choice, and restraint):
${profile.fewShotSamples.map((s, i) => `Sample ${i + 1}: "${s}"`).join("\n")}
  `.trim();
}

// ----------------------------------------------------------------------------
// 3. SINGLE-SOURCE-OF-TRUTH ZOD SCHEMA (Auto-converted via z.toJSONSchema!)
// ----------------------------------------------------------------------------
// Notice: We no longer write a second `geminiSchema` object!
// `MorrowAIClient` automatically runs Zod v4 `z.toJSONSchema()`, so every
// `.describe()` below is actually sent over the wire to Gemini.
const BrandAlignedTweetSchema = z.object({
  tweet: z
    .string()
    .max(280, "Tweet exceeded X's 280-character limit")
    .describe("The ready-to-post X update written strictly in the creator's voice. Aim under 240 characters."),
  voiceNotes: z
    .string()
    .describe("1 short sentence explaining how this draft preserved the creator's exact tone and avoided invented claims."),
  guardrailCheck: z
    .boolean()
    .describe("True if zero unstated facts/claims and zero banned phrases were introduced."),
});

type BrandAlignedTweet = z.infer<typeof BrandAlignedTweetSchema>;

// ----------------------------------------------------------------------------
// 4. RUN THE A/B BRAND BRAIN EXPERIMENT
// ----------------------------------------------------------------------------
async function runBrandBrainLesson() {
  console.log("==========================================================");
  console.log(" STAGE 2, LESSON 1: BRAND BRAIN & VOICE CONDITIONING      ");
  console.log("==========================================================\n");

  const rawDraft = `
    people keep on mentioning claude everytime when it comes to motion graphics, web design and a lot more

    Not that am against it, but why is not much thought and attention given to other one agents like codex, especially codex

    🤔
  `.trim();

  console.log("📥 Original Raw Draft:\n" + rawDraft);
  console.log("\n==========================================================");

  for (const profile of [zaphAuthenticBuilderVoice, crispEssayistVoice]) {
    console.log(`\n🧠 Applying Brand Brain: [${profile.profileName}]`);
    console.log(`⏳ Calling primary model (${MORROW_MODELS.frontier}) with auto-fallback (${MORROW_MODELS.fast})...\n`);

    const systemInstruction = compileBrandBrainSystemPrompt(profile);

    // Notice: NO manual `geminiSchema` needed anymore!
    const result = await morrow.generateStructured<BrandAlignedTweet>({
      prompt: `Polish this raw draft for X while preserving the author's exact intent and voice:\n\n"${rawDraft}"`,
      systemInstruction,
      temperature: 0.4,
      schema: BrandAlignedTweetSchema,
    });

    const length = result.data.tweet.length;
    console.log("----------------------------------------------------------");
    console.log(result.data.tweet);
    console.log("----------------------------------------------------------");
    console.log(`📏 Length: ${length}/280 chars ${length <= 280 ? "✅" : "❌"}`);
    console.log(`🛡️ Guardrail Check: ${result.data.guardrailCheck ? "✅ Clean" : "⚠️ Flagged"}`);
    console.log(`📝 Voice Notes: ${result.data.voiceNotes}`);
    console.log("📊 Telemetry:", result.metrics);
  }
}

runBrandBrainLesson().catch(console.error);
